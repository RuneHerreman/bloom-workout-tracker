using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// Reads the Dutch food composition table NEVO-online 2025/9.0: a zip with `NEVO2025_v9.0.csv`, one food per row with its Dutch
/// and English name, Dutch synonyms and nutrients per 100 g (decimal commas, `|` between the columns). Licence CC BY 4.0 since
/// 11 December 2026, RIVM named as the source.
/// </summary>
public static partial class NevoDataset
{
    public const string Dataset = "NEVO";
    public const string IdPrefix = "nevo:";

    private const int EnglishColumn = 5, DutchColumn = 4, CodeColumn = 3, SynonymColumn = 6, UnitColumn = 7, FirstNutrient = 11;

    [GeneratedRegex(@"^NEVO\d{4}_v[\d.]+\.csv$", RegexOptions.IgnoreCase)]
    private static partial Regex FoodsFile();

    /// <summary>"Kool bloem- rauw": the first part of a compound comes after it, with a hyphen.</summary>
    [GeneratedRegex(@"^(\p{L}+) (\p{L}+)-(?=$| (?!en |of ))")]
    private static partial Regex Inverted();

    public static bool IsNevo(string path)
    {
        if (path.EndsWith(".csv", StringComparison.OrdinalIgnoreCase)) return FoodsFile().IsMatch(Path.GetFileName(path));
        if (!path.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)) return false;
        using var zip = ZipFile.OpenRead(path);
        return zip.Entries.Any(e => FoodsFile().IsMatch(e.Name));
    }

    public static IEnumerable<GenericFood> Stream(string path)
    {
        if (path.EndsWith(".csv", StringComparison.OrdinalIgnoreCase))
        {
            using var file = File.OpenRead(path);
            foreach (var food in Read(file)) yield return food;
            yield break;
        }
        using var zip = ZipFile.OpenRead(path);
        using var entry = zip.Entries.First(e => FoodsFile().IsMatch(e.Name)).Open();
        foreach (var food in Read(entry)) yield return food;
    }

    public static IEnumerable<GenericFood> Read(Stream csv)
    {
        using var reader = new StreamReader(csv, Encoding.UTF8);
        string?[]? codes = null;
        while (reader.ReadLine() is { } line)
        {
            var row = Fields(line);
            if (codes is null) { codes = [.. row.Select((h, i) => i < FirstNutrient ? null : h.Split(' ')[0])]; continue; }
            if (Map(row, codes) is { } food) yield return food;
        }
    }

    private static GenericFood? Map(List<string> row, string?[] codes)
    {
        // Baby milk and drip feeds are per 100 ml; every value in the table is per 100 g.
        if (row.Count <= FirstNutrient || row[CodeColumn].Length == 0 || row[UnitColumn] != "per 100g") return null;
        var amounts = new Dictionary<string, decimal>(StringComparer.Ordinal);
        for (var i = FirstNutrient; i < row.Count && i < codes.Length; i++)
            if (codes[i] is { } code && decimal.TryParse(row[i].Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var value) && value >= 0)
                amounts[code] = value;
        decimal? Core(string code) => amounts.TryGetValue(code, out var v) ? Math.Round(v, 2) : null;

        var dutch = row[DutchColumn];
        var synonyms = string.Join('|', new[] { Inverted().Replace(dutch, m => $"{m.Groups[1].Value} {m.Groups[2].Value}{m.Groups[1].Value.ToLowerInvariant()}") }.Concat(Synonyms(row[SynonymColumn])));
        return new GenericFood
        {
            Id = $"{IdPrefix}{row[CodeColumn]}",
            Dataset = Dataset,
            Name = Cut(EnglishName(row[EnglishColumn]), GenericFood.MaxNameLength),
            LocalName = Cut(DutchName(dutch), GenericFood.MaxNameLength),
            Synonyms = Cut(synonyms, GenericFood.MaxSynonymsLength),
            Kcal = Core("ENERCC"),
            ProteinG = Core("PROT"),
            CarbsG = Core("CHO"),
            FatG = Core("FAT"),
            FibreG = Core("FIBT"),
            Other = NevoNutrients.Read(amounts),
        };
    }

    /// <summary>
    /// Next to "Kool bloem- rauw" written as "Kool bloemkool rauw", so both "kool" and "bloemkool" find it.
    /// "Biologische kippeneieren/kippeneieren rauw" is two names, but "Hartige taart groente/kaas" is one: a part only counts as a name
    /// when it starts with a capital, as the first always does.
    /// </summary>
    private static IEnumerable<string> Synonyms(string text)
    {
        foreach (var part in text.Split('/', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
            if (char.IsUpper(part[0])) yield return part;
    }

    /// <summary>The name as people say it: "Kool bloem- rauw" is "Bloemkool rauw", "Appel z schil gem" is "Appel zonder schil gemiddeld".</summary>
    public static string DutchName(string name)
    {
        name = Inverted().Replace(name, m => char.ToUpperInvariant(m.Groups[2].Value[0]) + m.Groups[2].Value[1..] + m.Groups[1].Value.ToLowerInvariant());
        return Written(name, DutchShort);
    }

    public static string EnglishName(string name) => Written(name, EnglishShort);

    private static readonly Dictionary<string, string> DutchShort = new(StringComparer.Ordinal)
    { ["m"] = "met", ["z"] = "zonder", ["gem"] = "gemiddeld", ["obv"] = "op basis van" };

    private static readonly Dictionary<string, string> EnglishShort = new(StringComparer.Ordinal)
    { ["w"] = "with", ["wo"] = "without", ["av"] = "average" };

    private static string Written(string name, Dictionary<string, string> shorts) =>
        string.Join(' ', name.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(w => shorts.GetValueOrDefault(w, w)));

    /// <summary>The fields of a line: quoted, `|` between them, a quote inside doubled.</summary>
    private static List<string> Fields(string line)
    {
        var fields = new List<string>();
        var field = new StringBuilder();
        var quoted = false;
        for (var i = 0; i < line.Length; i++)
        {
            if (line[i] == '"')
            {
                if (quoted && i + 1 < line.Length && line[i + 1] == '"') { field.Append('"'); i++; }
                else quoted = !quoted;
            }
            else if (line[i] == '|' && !quoted) { fields.Add(field.ToString().Trim()); field.Clear(); }
            else field.Append(line[i]);
        }
        fields.Add(field.ToString().Trim());
        return fields;
    }

    private static string Cut(string text, int max) => text.Length <= max ? text : text[..(max - 1)].TrimEnd() + "…";
}

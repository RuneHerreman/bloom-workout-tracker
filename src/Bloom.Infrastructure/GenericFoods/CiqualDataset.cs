using System.Globalization;
using System.Xml;
using SharpCompress.Archives;
using SharpCompress.Common;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// Reads ANSES's Ciqual French food composition table (#276): the XML download (a .7z holding `alim_`, `const_` and
/// `compo_` files, 3,484 foods with French and English names). Licence: Open Licence, source and version date named.
/// Amounts per 100 g, already in the catalog's units. "traces" counts as 0, "&lt; 0,5" as half of 0,5 and "-" as unknown.
/// </summary>
public static class CiqualDataset
{
    public const string Dataset = "Ciqual";
    public const string IdPrefix = "ciqual:";

    public static bool IsCiqual(string path) => path.EndsWith(".7z", StringComparison.OrdinalIgnoreCase);

    /// <summary>Unpacks the archive to a temp folder (the 69 MB composition file is read as a stream), reads it and removes it.</summary>
    public static IEnumerable<GenericFood> Stream(string path)
    {
        if (Directory.Exists(path)) return Read(path);   // already unpacked
        var folder = Path.Combine(Path.GetTempPath(), $"bloom-ciqual-{Guid.NewGuid():N}");
        Directory.CreateDirectory(folder);
        try
        {
            using (var archive = ArchiveFactory.OpenArchive(path))
                foreach (var entry in archive.Entries.Where(e => !e.IsDirectory))
                    entry.WriteToDirectory(folder, new ExtractionOptions { ExtractFullPath = false, Overwrite = true });
            return Read(folder).ToList();
        }
        finally
        {
            try { Directory.Delete(folder, recursive: true); } catch (IOException) { /* temp dir: cleaned up eventually */ }
        }
    }

    /// <summary>The foods from the three XML files in a folder.</summary>
    public static IEnumerable<GenericFood> Read(string folder)
    {
        string Find(string prefix) => Directory.EnumerateFiles(folder, $"{prefix}*.xml").FirstOrDefault()
                                      ?? throw new InvalidDataException($"No {prefix}*.xml in the Ciqual download.");
        var names = Names(Find("alim_2"));   // alim_2025…, not alim_grp_…
        var amounts = new Dictionary<int, Dictionary<int, decimal>>();
        foreach (var (food, constituent, value) in Amounts(Find("compo_")))
        {
            if (!names.ContainsKey(food) || !CiqualNutrients.Wanted.Contains(constituent)) continue;
            if (!amounts.TryGetValue(food, out var map)) amounts[food] = map = [];
            map[constituent] = value;
        }
        foreach (var (code, (french, english)) in names)
        {
            var found = amounts.GetValueOrDefault(code) ?? [];
            var name = Shorten(english ?? french!);
            decimal? Core(int c) => found.TryGetValue(c, out var v) ? Math.Round(v, 2) : null;
            decimal? First(params int[] codes) => codes.Select(Core).FirstOrDefault(v => v is not null);
            yield return new GenericFood
            {
                Id = $"{IdPrefix}{code.ToString(CultureInfo.InvariantCulture)}",
                Dataset = Dataset,
                Name = name,
                LocalName = french is null || french == name ? null : Shorten(french),
                Kcal = First(CiqualNutrients.Kcal, CiqualNutrients.KcalJones),
                ProteinG = First(CiqualNutrients.Protein, CiqualNutrients.ProteinCrude),
                CarbsG = Core(CiqualNutrients.Carbs),
                FatG = Core(CiqualNutrients.Fat),
                FibreG = Core(CiqualNutrients.Fibre),
                Other = CiqualNutrients.Read(found),
            };
        }
    }

    private static Dictionary<int, (string? French, string? English)> Names(string path)
    {
        var names = new Dictionary<int, (string?, string?)>();
        using var xml = Open(path);
        while (xml.ReadToFollowing("ALIM"))
        {
            using var item = xml.ReadSubtree();
            int? code = null; string? french = null, english = null;
            foreach (var (name, text) in Fields(item))
            {
                switch (name)
                {
                    case "alim_code": code = int.TryParse(text.Trim(), CultureInfo.InvariantCulture, out var c) ? c : null; break;
                    case "alim_nom_fr": french = Clean(text); break;
                    case "alim_nom_eng": english = Clean(text); break;
                }
            }
            if (code is { } id && (french ?? english) is not null) names[id] = (french, english);
        }
        return names;
    }

    private static IEnumerable<(int Food, int Constituent, decimal Value)> Amounts(string path)
    {
        using var xml = Open(path);
        while (xml.ReadToFollowing("COMPO"))
        {
            using var item = xml.ReadSubtree();
            int? food = null, constituent = null; string? teneur = null;
            foreach (var (name, text) in Fields(item))
            {
                switch (name)
                {
                    case "alim_code": food = int.TryParse(text.Trim(), CultureInfo.InvariantCulture, out var f) ? f : null; break;
                    case "const_code": constituent = int.TryParse(text.Trim(), CultureInfo.InvariantCulture, out var c) ? c : null; break;
                    case "teneur": teneur = text; break;
                }
            }
            if (food is { } a && constituent is { } b && Amount(teneur) is { } value) yield return (a, b, value);
        }
    }

    /// <summary>"59,7" is 59.7, "traces" 0, "&lt; 0,01" half of 0.01; "-" (not analysed) and anything else is unknown.</summary>
    public static decimal? Amount(string? text)
    {
        var t = text?.Trim();
        if (string.IsNullOrEmpty(t) || t == "-") return null;
        if (t.Equals("traces", StringComparison.OrdinalIgnoreCase)) return 0;
        var below = t.StartsWith('<');
        if (below) t = t[1..].Trim();
        if (!decimal.TryParse(t.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var value) || value < 0) return null;
        return below ? value / 2 : value;
    }

    /// <summary>The child elements of the current one with their text (an empty element, like `&lt;min missing=" " /&gt;`, has none).</summary>
    private static IEnumerable<(string Name, string Text)> Fields(XmlReader item)
    {
        item.Read();   // the parent
        item.Read();
        while (!item.EOF && item.NodeType != XmlNodeType.EndElement)
        {
            if (item.NodeType != XmlNodeType.Element) { item.Read(); continue; }
            var name = item.LocalName;
            if (item.IsEmptyElement) { item.Read(); continue; }
            yield return (name, item.ReadElementContentAsString());   // moves past the closing tag
        }
    }

    private static string? Clean(string text) => string.IsNullOrWhiteSpace(text) ? null : text.Trim();

    private static XmlReader Open(string path) =>
        XmlReader.Create(path, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, IgnoreWhitespace = true });

    private static string Shorten(string text) =>
        text.Length <= GenericFood.MaxNameLength ? text : text[..(GenericFood.MaxNameLength - 1)].TrimEnd() + "…";
}

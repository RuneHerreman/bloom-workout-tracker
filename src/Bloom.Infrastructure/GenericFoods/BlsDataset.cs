using System.Globalization;
using System.IO.Compression;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// Reads the German national nutrient database, the Bundeslebensmittelschlüssel 4.0 (#275): a zip holding
/// `BLS_4_0_Daten_2025_DE.xlsx`, one food per row (code, German name, English name), then 138 nutrients with three columns
/// each (value per 100 g, data origin, reference). Licence CC BY 4.0, Max Rubner-Institut as publisher.
/// </summary>
public static class BlsDataset
{
    public const string Dataset = "BLS";
    public const string IdPrefix = "bls:";

    /// <summary>The zip is a BLS download when it holds an Excel file and no JSON (USDA's).</summary>
    public static bool IsBls(string path)
    {
        if (!path.EndsWith(".zip", StringComparison.OrdinalIgnoreCase)) return false;
        using var zip = ZipFile.OpenRead(path);
        return zip.Entries.Any(e => e.FullName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase) && e.Name.Contains("Daten", StringComparison.OrdinalIgnoreCase));
    }

    public static IEnumerable<GenericFood> Stream(string path)
    {
        if (!path.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase))
        {
            // The sheet is inside a zip inside the download: take the workbook out first (14 MB).
            using var zip = ZipFile.OpenRead(path);
            var entry = zip.Entries.FirstOrDefault(e => e.FullName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase) && e.Name.Contains("Daten", StringComparison.OrdinalIgnoreCase))
                        ?? throw new InvalidDataException($"{path} has no BLS data workbook in it.");
            var temp = Path.Combine(Path.GetTempPath(), $"bloom-bls-{Guid.NewGuid():N}.xlsx");
            try
            {
                entry.ExtractToFile(temp);
                foreach (var food in Stream(temp)) yield return food;
            }
            finally
            {
                try { File.Delete(temp); } catch (IOException) { /* temp dir: cleaned up eventually */ }
            }
            yield break;
        }

        string?[]? columns = null;
        foreach (var row in XlsxSheet.Rows(path))
        {
            if (columns is null) { columns = Header(row); continue; }
            if (Map(row, columns) is { } food) yield return food;
        }
    }

    /// <summary>The nutrient code of each column ("ENERCC Energie ..." is ENERCC); null for the name, origin and reference columns.</summary>
    private static string?[] Header(string?[] row) =>
        row.Select(h =>
        {
            if (h is null || h.Contains("Datenherkunft", StringComparison.Ordinal) || h.Contains("Referenz", StringComparison.Ordinal)) return null;
            var space = h.IndexOf(' ', StringComparison.Ordinal);
            return space > 0 ? h[..space] : null;
        }).ToArray();

    private static GenericFood? Map(string?[] row, string?[] columns)
    {
        var code = row.ElementAtOrDefault(0);
        var german = row.ElementAtOrDefault(1);
        var english = row.ElementAtOrDefault(2);
        if (string.IsNullOrWhiteSpace(code) || code.Length > GenericFood.MaxIdLength - IdPrefix.Length || string.IsNullOrWhiteSpace(german ?? english)) return null;

        var amounts = new Dictionary<string, decimal>(StringComparer.Ordinal);
        for (var i = 3; i < row.Length && i < columns.Length; i++)
            if (columns[i] is { } nutrient && row[i] is { } text
                && decimal.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value) && value >= 0)
                amounts[nutrient] = value;

        decimal? Core(string nutrient) => amounts.TryGetValue(nutrient, out var v) ? Math.Round(v, 2) : null;
        var name = Shorten(english ?? german!);
        return new GenericFood
        {
            Id = $"{IdPrefix}{code}",
            Dataset = Dataset,
            Name = name,
            LocalName = german is null || german == name ? null : Shorten(german),
            Kcal = Core("ENERCC") ?? (Core("ENERCJ") is { } kj ? Math.Round(kj / 4.184m, 2) : null),
            ProteinG = Core("PROT625"),
            CarbsG = Core("CHO"),
            FatG = Core("FAT"),
            FibreG = Core("FIBT"),
            Other = BlsNutrients.Read(amounts),
        };
    }

    private static string Shorten(string text) =>
        text.Length <= GenericFood.MaxNameLength ? text : text[..(GenericFood.MaxNameLength - 1)].TrimEnd() + "…";
}

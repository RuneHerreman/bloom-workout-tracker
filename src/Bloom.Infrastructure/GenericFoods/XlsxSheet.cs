using System.IO.Compression;
using System.Xml;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// The first sheet of an .xlsx file, row by row, without loading it (the BLS sheet is 100 MB of XML and the API runs in
/// 512 MB). Only the cell text matters here: shared strings are read up front (a few MB), the sheet is streamed.
/// </summary>
public static class XlsxSheet
{
    /// <summary>Every row as its cells by column (0-based, null where empty); rows are as wide as their last filled cell.</summary>
    public static IEnumerable<string?[]> Rows(string path)
    {
        using var zip = ZipFile.OpenRead(path);
        var strings = SharedStrings(zip);
        var entry = zip.GetEntry("xl/worksheets/sheet1.xml") ?? throw new InvalidDataException($"{path} has no first sheet.");
        using var stream = entry.Open();
        using var xml = XmlReader.Create(stream, new XmlReaderSettings { IgnoreWhitespace = true, DtdProcessing = DtdProcessing.Prohibit });
        while (xml.ReadToFollowing("row"))
        {
            using var row = xml.ReadSubtree();
            yield return ReadRow(row, strings);
        }
    }

    private static string?[] ReadRow(XmlReader row, List<string> strings)
    {
        var cells = new List<(int Column, string? Text)>();
        row.Read();   // <row>
        while (row.Read())
        {
            if (row.NodeType != XmlNodeType.Element || row.LocalName != "c") continue;
            var column = ColumnIndex(row.GetAttribute("r"));
            var type = row.GetAttribute("t");
            string? text = null;
            if (!row.IsEmptyElement)
            {
                using var cell = row.ReadSubtree();
                cell.Read();
                while (cell.Read())
                {
                    if (cell.NodeType != XmlNodeType.Element) continue;
                    if (cell.LocalName == "v") text = cell.ReadElementContentAsString();
                    else if (cell.LocalName == "is") text = cell.ReadElementContentAsString();
                }
            }
            if (text is not null && type == "s" && int.TryParse(text, out var i) && i >= 0 && i < strings.Count) text = strings[i];
            cells.Add((column, text));
        }
        var width = cells.Count == 0 ? 0 : cells.Max(c => c.Column) + 1;
        var result = new string?[width];
        foreach (var (column, text) in cells) result[column] = string.IsNullOrWhiteSpace(text) ? null : text.Trim();
        return result;
    }

    /// <summary>"AB12" is column 27.</summary>
    private static int ColumnIndex(string? reference)
    {
        var n = 0;
        foreach (var c in reference ?? "A")
        {
            if (!char.IsAsciiLetter(c)) break;
            n = n * 26 + (char.ToUpperInvariant(c) - 'A' + 1);
        }
        return Math.Max(n - 1, 0);
    }

    private static List<string> SharedStrings(ZipArchive zip)
    {
        var list = new List<string>();
        var entry = zip.GetEntry("xl/sharedStrings.xml");
        if (entry is null) return list;
        using var stream = entry.Open();
        using var xml = XmlReader.Create(stream, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit });
        while (xml.ReadToFollowing("si"))
        {
            using var item = xml.ReadSubtree();
            item.Read();
            var text = new System.Text.StringBuilder();
            while (item.Read())
                if (item.NodeType == XmlNodeType.Element && item.LocalName == "t") text.Append(item.ReadElementContentAsString());
            list.Add(text.ToString());
        }
        return list;
    }
}

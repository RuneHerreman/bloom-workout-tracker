using System.Buffers.Binary;
using System.Globalization;
using System.Text;

namespace Bloom.Infrastructure.MealIdeas;

/// <summary>
/// Reads the numeric columns of a SAS transport (XPORT v5) file, the format NHANES publishes: 80-byte header records,
/// one 140-byte descriptor per variable, then fixed-width rows with IBM floating point numbers.
/// </summary>
public static class XptReader
{
    private const int Record = 80;

    /// <summary>Each row's values of <paramref name="columns"/>, in that order; NaN where the value is missing.</summary>
    public static IEnumerable<double[]> Read(Stream stream, params string[] columns)
    {
        var header = new byte[Record];
        var namestrSize = 140;
        var count = 0;
        while (true)
        {
            if (!Fill(stream, header)) throw new InvalidDataException("Not a SAS transport file.");
            var text = Encoding.ASCII.GetString(header);
            if (text.StartsWith("HEADER RECORD*******MEMBER", StringComparison.Ordinal))
                namestrSize = int.Parse(text.AsSpan(74, 4), CultureInfo.InvariantCulture);
            if (!text.StartsWith("HEADER RECORD*******NAMESTR", StringComparison.Ordinal)) continue;
            count = int.Parse(text.AsSpan(54, 4), CultureInfo.InvariantCulture);
            break;
        }

        // The descriptors are padded to a whole number of records.
        var descriptors = new byte[(count * namestrSize + Record - 1) / Record * Record];
        if (!Fill(stream, descriptors)) throw new InvalidDataException("The variable list is cut off.");
        var variables = new Dictionary<string, (int Position, int Length)>(StringComparer.OrdinalIgnoreCase);
        var width = 0;
        for (var i = 0; i < count; i++)
        {
            var d = descriptors.AsSpan(i * namestrSize, namestrSize);
            var length = BinaryPrimitives.ReadInt16BigEndian(d[4..]);
            var position = BinaryPrimitives.ReadInt32BigEndian(d[84..]);
            variables[Encoding.ASCII.GetString(d.Slice(8, 8)).TrimEnd()] = (position, length);
            width = Math.Max(width, position + length);
        }
        var wanted = columns.Select(c => variables.TryGetValue(c, out var v) ? v : throw new InvalidDataException($"No {c} column.")).ToList();

        if (!Fill(stream, header) || !Encoding.ASCII.GetString(header).StartsWith("HEADER RECORD*******OBS", StringComparison.Ordinal))
            throw new InvalidDataException("No observations in the file.");

        return Rows(stream, width, wanted);
    }

    private static IEnumerable<double[]> Rows(Stream stream, int width, List<(int Position, int Length)> wanted)
    {
        var row = new byte[width];
        while (Fill(stream, row))
        {
            // The last record is padded with blanks.
            if (row.AsSpan().IndexOfAnyExcept((byte)' ') < 0) continue;
            yield return wanted.Select(w => Number(row.AsSpan(w.Position, w.Length))).ToArray();
        }
    }

    private static bool Fill(Stream stream, byte[] buffer) => stream.ReadAtLeast(buffer, buffer.Length, throwOnEndOfStream: false) == buffer.Length;

    /// <summary>IBM base-16 floating point; a missing value is a letter, dot or underscore followed by zeros.</summary>
    private static double Number(ReadOnlySpan<byte> bytes)
    {
        Span<byte> full = stackalloc byte[8];
        full.Clear();
        bytes[..Math.Min(8, bytes.Length)].CopyTo(full);
        var bits = BinaryPrimitives.ReadUInt64BigEndian(full);
        var fraction = bits & 0x00FFFFFFFFFFFFFFUL;
        if (fraction == 0) return full[0] == 0 ? 0 : double.NaN;
        var exponent = (full[0] & 0x7F) - 64;
        var value = fraction / Math.Pow(2, 56) * Math.Pow(16, exponent);
        return (full[0] & 0x80) != 0 ? -value : value;
    }
}

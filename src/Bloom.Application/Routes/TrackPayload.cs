using System.Buffers;
using System.IO.Compression;
using System.Text;

namespace Bloom.Application.Routes;

/// <summary>
/// The form a track file is stored in on its exercise, and back. The logbook stores a file as base64 of gzip: GPX and TCX as their text, FIT as its
/// bytes. Older rows hold plain base64 or the raw XML, so those are accepted too (the same detection as the frontend's <c>decodeGpx</c>).
/// </summary>
public static class TrackPayload
{
    /// <summary>A GPX of a day-long ride is tens of MB at the most; anything bigger after unzipping is refused.</summary>
    public const int MaxXmlBytes = 100 * 1024 * 1024;

    /// <summary>The points of a stored file, whichever kind it is.</summary>
    public static IReadOnlyList<TrackPoint> Points(string stored)
    {
        if (IsXml(stored)) return TrackParser.Parse(stored);
        var bytes = Bytes(stored);
        return FitReader.IsFit(bytes) ? FitTrack.Parse(bytes) : TrackParser.Parse(Encoding.UTF8.GetString(bytes));
    }

    public static string ToXml(string stored) => IsXml(stored) ? stored : Encoding.UTF8.GetString(Bytes(stored));

    /// <summary>A file as it is stored.</summary>
    public static string Store(byte[] file)
    {
        using var packed = new MemoryStream();
        using (var gzip = new GZipStream(packed, CompressionLevel.Optimal, leaveOpen: true)) gzip.Write(file);
        return Convert.ToBase64String(packed.GetBuffer(), 0, (int)packed.Length);
    }

    private static bool IsXml(string stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) throw new InvalidTrackException("The file is empty.");
        return stored.TrimStart().StartsWith('<');
    }

    private static byte[] Bytes(string stored)
    {
        byte[] bytes;
        try { bytes = Convert.FromBase64String(stored); }
        catch (FormatException) { throw new InvalidTrackException("The file isn't GPX, TCX or FIT."); }
        return IsGzip(bytes) ? Gunzip(bytes, MaxXmlBytes) : bytes;
    }

    internal static bool IsGzip(byte[] bytes) => bytes.Length >= 2 && bytes[0] == 0x1f && bytes[1] == 0x8b;

    internal static byte[] Gunzip(byte[] bytes, int max)
    {
        try
        {
            using var gzip = new GZipStream(new MemoryStream(bytes), CompressionMode.Decompress);
            return ReadAll(gzip, max);
        }
        catch (InvalidDataException) { throw new InvalidTrackException("The file is corrupt (bad compression)."); }
    }

    /// <summary>Reads to the end, but never more than <paramref name="max"/> bytes: a small file can unpack to any size.</summary>
    internal static byte[] ReadAll(Stream from, int max)
    {
        using var all = new MemoryStream();
        var buffer = ArrayPool<byte>.Shared.Rent(81920);
        try
        {
            int read;
            while ((read = from.Read(buffer, 0, buffer.Length)) > 0)
            {
                if (all.Length + read > max) throw new InvalidTrackException("The file is too large.");
                all.Write(buffer, 0, read);
            }
        }
        finally { ArrayPool<byte>.Shared.Return(buffer); }
        return all.ToArray();
    }
}

/// <summary>The stored file can't be turned into a track. Carries a reason that is safe to show.</summary>
public sealed class InvalidTrackException(string message) : Exception(message);

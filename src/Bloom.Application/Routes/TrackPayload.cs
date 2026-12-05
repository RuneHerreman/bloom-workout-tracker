using System.IO.Compression;
using System.Text;

namespace Bloom.Application.Routes;

/// <summary>
/// Reads a workout's stored track file back to XML text. The logbook stores GPX as base64 of gzip; older rows hold
/// plain base64 or the raw XML, so all three are accepted (the same detection as the frontend's <c>decodeGpx</c>).
/// </summary>
public static class TrackPayload
{
    /// <summary>A GPX of a day-long ride is tens of MB at the most; anything bigger after unzipping is refused.</summary>
    public const int MaxXmlBytes = 100 * 1024 * 1024;

    public static string ToXml(string stored)
    {
        if (string.IsNullOrWhiteSpace(stored)) throw new InvalidTrackException("The file is empty.");
        if (stored.TrimStart().StartsWith('<')) return stored;

        byte[] bytes;
        try { bytes = Convert.FromBase64String(stored); }
        catch (FormatException) { throw new InvalidTrackException("The file isn't GPX or TCX."); }

        if (bytes.Length >= 2 && bytes[0] == 0x1f && bytes[1] == 0x8b)
        {
            try
            {
                using var gzip = new GZipStream(new MemoryStream(bytes), CompressionMode.Decompress);
                using var limited = new MemoryStream();
                var buffer = new byte[81920];
                int read;
                while ((read = gzip.Read(buffer, 0, buffer.Length)) > 0)
                {
                    limited.Write(buffer, 0, read);
                    if (limited.Length > MaxXmlBytes) throw new InvalidTrackException("The file is too large.");
                }
                return Encoding.UTF8.GetString(limited.GetBuffer(), 0, (int)limited.Length);
            }
            catch (InvalidDataException) { throw new InvalidTrackException("The file is corrupt (bad compression)."); }
        }

        return Encoding.UTF8.GetString(bytes);
    }
}

/// <summary>The stored file can't be turned into a track. Carries a reason that is safe to show.</summary>
public sealed class InvalidTrackException(string message) : Exception(message);

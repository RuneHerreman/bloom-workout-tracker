using System.IO.Compression;

namespace Bloom.Application.Routes;

/// <summary>An uploaded FIT file as it came: bare, gzipped (<c>.fit.gz</c>) or in a zip with one FIT file, as the watch makers' sites hand them out.</summary>
public static class TrackUpload
{
    /// <summary>As sent. Below what the API and the proxy before it let through (30 MB).</summary>
    public const int MaxBytes = 25 * 1024 * 1024;

    /// <summary>Reads the upload, never more of it than <see cref="MaxBytes"/>.</summary>
    public static async Task<byte[]> Receive(Stream upload, CancellationToken ct)
    {
        using var all = new MemoryStream();
        var buffer = new byte[81920];
        int read;
        while ((read = await upload.ReadAsync(buffer, ct)) > 0)
        {
            if (all.Length + read > MaxBytes) throw new InvalidTrackException("The file is too large.");
            all.Write(buffer, 0, read);
        }
        return all.ToArray();
    }

    /// <summary>The FIT file inside.</summary>
    public static byte[] Unpack(byte[] upload)
    {
        if (upload.Length == 0) throw new InvalidTrackException("The file is empty.");
        var file = IsZip(upload) ? FromZip(upload) : upload;
        if (TrackPayload.IsGzip(file)) file = TrackPayload.Gunzip(file, FitTrack.MaxBytes);
        return FitReader.IsFit(file) ? file : throw new InvalidTrackException("The file isn't a FIT file.");
    }

    private static bool IsZip(byte[] file) => file.AsSpan().StartsWith("PK\u0003\u0004"u8);

    private static byte[] FromZip(byte[] zip)
    {
        try
        {
            using var archive = new ZipArchive(new MemoryStream(zip), ZipArchiveMode.Read);
            // A Mac adds a hidden "._" twin of every file.
            var found = archive.Entries.Where(e => IsFitName(e.Name) && !e.Name.StartsWith('.')).Take(2).ToList();
            if (found.Count == 0) throw new InvalidTrackException("The zip has no FIT file.");
            if (found.Count > 1) throw new InvalidTrackException("The zip has more than one FIT file.");
            using var entry = found[0].Open();
            return TrackPayload.ReadAll(entry, FitTrack.MaxBytes);
        }
        catch (Exception ex) when (ex is InvalidDataException or NotSupportedException or EndOfStreamException)
        {
            throw new InvalidTrackException("The file is damaged.");
        }
    }

    private static bool IsFitName(string name) =>
        name.EndsWith(".fit", StringComparison.OrdinalIgnoreCase) || name.EndsWith(".fit.gz", StringComparison.OrdinalIgnoreCase);
}

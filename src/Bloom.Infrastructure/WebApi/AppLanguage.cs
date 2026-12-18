namespace Bloom.Infrastructure.WebApi;

/// <summary>The language the app is in, as the client says it in <c>Accept-Language</c>.</summary>
internal static class AppLanguage
{
    private static readonly string[] Known = ["en", "nl", "fr", "de"];

    /// <summary>"nl", "fr", "de" or "en" from a header like "nl-BE,nl;q=0.9"; null for anything else.</summary>
    public static string? From(Microsoft.Extensions.Primitives.StringValues header)
    {
        if (header.ToString() is not { Length: > 0 } value) return null;
        var first = value.Split(',', 2)[0].Split(';', 2)[0].Trim();
        var language = first.Split('-', 2)[0].ToLowerInvariant();
        return Known.Contains(language) ? language : null;
    }
}

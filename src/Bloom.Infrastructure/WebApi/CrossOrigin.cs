using Microsoft.AspNetCore.Cors.Infrastructure;

namespace Bloom.Infrastructure.WebApi;

/// <summary>
/// Which other sites may call the API with someone's session. None, unless they are in the settings: Bloom's own pages come from
/// the same address. In development the pages come from another port of this machine (Vite), so there localhost may.
/// </summary>
public static class CrossOrigin
{
    /// <summary>A list of origins, such as <c>https://bloom.example.com</c> (<c>AllowedOrigins__0</c> in an env file).</summary>
    public const string SettingName = "AllowedOrigins";

    public static void Configure(CorsOptions options, IReadOnlyCollection<string> allowed, bool isDevelopment)
    {
        var origins = allowed.Select(o => o.Trim().TrimEnd('/')).ToHashSet(StringComparer.OrdinalIgnoreCase);
        options.AddDefaultPolicy(policy => policy
            .SetIsOriginAllowed(origin => origins.Contains(origin) || (isDevelopment && IsThisMachine(origin)))
            .AllowAnyMethod()
            .AllowAnyHeader()
            .AllowCredentials()
            // Every authenticated GET is preflighted across origins (the dev setup): ask once per 10 minutes, not per request.
            .SetPreflightMaxAge(TimeSpan.FromMinutes(10)));
    }

    // A sandboxed page or a local file sends the word "null".
    private static bool IsThisMachine(string origin) =>
        Uri.TryCreate(origin, UriKind.Absolute, out var uri) && uri is { Scheme: "http" or "https", IsLoopback: true };
}

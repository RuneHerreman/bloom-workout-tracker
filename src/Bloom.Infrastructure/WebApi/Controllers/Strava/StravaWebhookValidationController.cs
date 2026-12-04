using System.Security.Cryptography;
using System.Text;
using Bloom.Infrastructure.Strava;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.WebApi.Controllers.Strava;

public sealed record StravaWebhookValidationRequest(
    [FromQuery(Name = "hub.mode")] string? Mode,
    [FromQuery(Name = "hub.challenge")] string? Challenge,
    [FromQuery(Name = "hub.verify_token")] string? VerifyToken,
    [FromServices] IOptions<StravaOptions> Options
);

/// <summary>
/// Strava's subscription handshake: it calls the callback with hub.challenge and our verify token,
/// and expects the challenge echoed back as JSON within 2 seconds.
/// </summary>
public static class StravaWebhookValidationController
{
    public static IResult Invoke([AsParameters] StravaWebhookValidationRequest request)
    {
        var options = request.Options.Value;
        if (!options.WebhooksEnabled) return TypedResults.NotFound();

        if (request.Mode != "subscribe"
            || string.IsNullOrEmpty(request.Challenge)
            || !TokenMatches(request.VerifyToken, options.WebhookVerifyToken))
            return TypedResults.StatusCode(StatusCodes.Status403Forbidden);

        return TypedResults.Json(new Dictionary<string, string> { ["hub.challenge"] = request.Challenge });
    }

    private static bool TokenMatches(string? given, string expected)
    {
        if (string.IsNullOrEmpty(given) || string.IsNullOrEmpty(expected)) return false;
        return CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(given), Encoding.UTF8.GetBytes(expected));
    }
}

using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.GoogleHealth;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;

/// <summary>
/// Google Health notifications. Every request must carry our secret in the Authorization header (that is also how
/// Google verifies the endpoint: with it 200, without it 401). The body is a verification ping or an array of
/// notifications; those are queued and answered at once with 204, the data is fetched in the background.
/// </summary>
public static class GoogleHealthWebhookController
{
    public static async Task<IResult> Invoke(HttpRequest request, IHealthChangeInbox inbox, IOptions<GoogleHealthOptions> options)
    {
        var o = options.Value;
        if (!o.WebhooksEnabled) return TypedResults.NotFound();
        if (!Authorized(request.Headers.Authorization.ToString(), o.WebhookAuthorization)) return TypedResults.Unauthorized();

        JsonDocument body;
        try
        {
            body = await JsonDocument.ParseAsync(request.Body, cancellationToken: request.HttpContext.RequestAborted);
        }
        catch (JsonException)
        {
            return TypedResults.BadRequest();
        }

        using (body)
        {
            if (body.RootElement.ValueKind == JsonValueKind.Object) return TypedResults.Ok(); // {"type":"verification"}
            if (body.RootElement.ValueKind != JsonValueKind.Array) return TypedResults.BadRequest();
            foreach (var n in Parse(body.RootElement, DateOnly.FromDateTime(DateTime.UtcNow)))
                inbox.Enqueue(n);
        }
        return TypedResults.NoContent();
    }

    /// <summary>Constant-time, so the secret can't be guessed a character at a time.</summary>
    public static bool Authorized(string given, string expected) =>
        expected.Length > "Bearer ".Length
        && CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(given), Encoding.UTF8.GetBytes(expected));

    /// <summary>Notifications from a payload; ones without a person or data type are skipped.</summary>
    public static IEnumerable<HealthChange> Parse(JsonElement array, DateOnly today)
    {
        foreach (var item in array.EnumerateArray())
        {
            if (!item.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Object) continue;
            var user = Str(data, "healthUserId");
            var type = Str(data, "dataType");
            if (string.IsNullOrWhiteSpace(user) || string.IsNullOrWhiteSpace(type)) continue;

            var dates = new List<DateOnly>();
            if (data.TryGetProperty("intervals", out var intervals) && intervals.ValueKind == JsonValueKind.Array)
            {
                foreach (var interval in intervals.EnumerateArray())
                {
                    if (!interval.TryGetProperty("civilIso8601TimeInterval", out var civil)) continue;
                    foreach (var edge in new[] { "startTime", "endTime" })
                        if (Date(Str(civil, edge)) is { } d) dates.Add(d);
                }
            }
            yield return new HealthChange(GoogleHealthApiClient.SourceName, user, DataOf(type),
                string.Equals(Str(data, "operation"), "DELETE", StringComparison.OrdinalIgnoreCase), Str(data, "recordId"),
                dates.Count > 0 ? dates.Min() : today, dates.Count > 0 ? dates.Max() : today, type);
        }
    }

    /// <summary>The data a notification's data type touches; unknown types touch nothing.</summary>
    public static HealthData DataOf(string dataType) => dataType.Trim().ToLowerInvariant() switch
    {
        "steps" => HealthData.Steps,
        "sleep" => HealthData.Sleep,
        "daily-resting-heart-rate" or "daily_resting_heart_rate"
            or "daily-heart-rate-variability" or "daily_heart_rate_variability"
            or "daily-oxygen-saturation" or "daily_oxygen_saturation"
            or "daily-respiratory-rate" or "daily_respiratory_rate"
            or "daily-vo2-max" or "daily_vo2_max" => HealthData.Heart,
        "weight" or "body-fat" or "body_fat" => HealthData.Body,
        "exercise" => HealthData.Exercise,
        "nutrition-log" or "nutrition_log" => HealthData.Nutrition,
        _ => HealthData.None,
    };

    private static string? Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private static DateOnly? Date(string? isoLocal) =>
        isoLocal is { Length: >= 10 } && DateOnly.TryParseExact(isoLocal[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
}

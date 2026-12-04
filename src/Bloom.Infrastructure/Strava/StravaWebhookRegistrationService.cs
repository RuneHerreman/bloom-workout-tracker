using System.Net.Http.Json;
using System.Text.Json.Serialization;
using Bloom.Infrastructure.Webhooks;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.Strava;

public record StravaPushSubscription(
    [property: JsonPropertyName("id")] long Id,
    [property: JsonPropertyName("callback_url")] string CallbackUrl
);

/// <summary>
/// On startup (only registered when Strava webhooks are enabled): finds our push subscription at Strava, or
/// creates it. Strava allows one subscription per app, so an existing subscription for a different callback URL
/// is reported but left alone rather than replaced behind someone else's back.
/// </summary>
public sealed class StravaWebhookRegistrationService(
    HttpClient http,
    IOptions<StravaOptions> stravaOptions,
    IOptions<WebhookOptions> webhookOptions,
    StravaWebhookState state,
    IHostApplicationLifetime lifetime,
    ILogger<StravaWebhookRegistrationService> logger
) : BackgroundService
{
    private const string SubscriptionsUrl = "https://www.strava.com/api/v3/push_subscriptions";
    public const string CallbackPath = "strava";

    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(30);
    private const int Attempts = 4;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Strava calls our callback while the subscription is created, so wait until we are listening.
        var started = new TaskCompletionSource();
        await using (lifetime.ApplicationStarted.Register(() => started.TrySetResult()))
        {
            await started.Task.WaitAsync(stoppingToken);
        }

        for (var attempt = 1; attempt <= Attempts && !stoppingToken.IsCancellationRequested; attempt++)
        {
            try
            {
                if (await EnsureSubscribed(stoppingToken)) return;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Strava webhook subscription failed (attempt {Attempt}/{Attempts})", attempt, Attempts);
            }

            if (attempt < Attempts)
                await Task.Delay(RetryDelay, stoppingToken);
        }
    }

    /// <summary>Returns true when a subscription for our callback exists afterwards.</summary>
    public async Task<bool> EnsureSubscribed(CancellationToken ct)
    {
        var strava = stravaOptions.Value;
        var callbackUrl = webhookOptions.Value.CallbackUrl(CallbackPath);

        var listUrl = $"{SubscriptionsUrl}?client_id={Uri.EscapeDataString(strava.ClientId)}&client_secret={Uri.EscapeDataString(strava.ClientSecret)}";
        var existing = await http.GetFromJsonAsync<List<StravaPushSubscription>>(listUrl, ct) ?? [];

        var ours = existing.FirstOrDefault(s => string.Equals(s.CallbackUrl.TrimEnd('/'), callbackUrl, StringComparison.OrdinalIgnoreCase));
        if (ours is not null)
        {
            state.Set(ours.Id);
            logger.LogInformation("Strava webhook subscription {SubscriptionId} is active for {CallbackUrl}", ours.Id, callbackUrl);
            return true;
        }

        if (existing.Count > 0)
        {
            logger.LogError(
                "Strava already has push subscription {SubscriptionId} for {OtherCallback}, not {CallbackUrl}. " +
                "Delete it at Strava (DELETE /push_subscriptions/{SubscriptionId}) if this instance should take over; webhooks stay off meanwhile.",
                existing[0].Id, existing[0].CallbackUrl, callbackUrl, existing[0].Id);
            return true; // retrying won't change anything
        }

        using var response = await http.PostAsync(SubscriptionsUrl, new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = strava.ClientId,
            ["client_secret"] = strava.ClientSecret,
            ["callback_url"] = callbackUrl,
            ["verify_token"] = strava.WebhookVerifyToken,
        }), ct);

        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(ct);
            logger.LogWarning("Strava refused the webhook subscription for {CallbackUrl} with {Status}: {Body}", callbackUrl, (int)response.StatusCode, body);
            return false;
        }

        var created = await response.Content.ReadFromJsonAsync<StravaPushSubscription>(ct)
                      ?? throw new InvalidOperationException("Strava subscription response was empty");
        state.Set(created.Id);
        logger.LogInformation("Created Strava webhook subscription {SubscriptionId} for {CallbackUrl}", created.Id, callbackUrl);
        return true;
    }
}

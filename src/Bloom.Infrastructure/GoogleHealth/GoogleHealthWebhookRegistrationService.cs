using System.Net.Http.Headers;
using System.Net.Http.Json;
using Bloom.Infrastructure.Webhooks;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.GoogleHealth;

/// <summary>
/// On startup (only when Google Health webhooks are on): makes sure our subscriber exists at Google with our callback
/// URL and secret, creating or updating it. Google verifies the callback while doing so, so this waits until the app
/// is listening. People are subscribed one by one when they connect (MANUAL policy), so disconnecting can unsubscribe.
/// </summary>
public sealed class GoogleHealthWebhookRegistrationService(
    HttpClient http,
    IOptions<GoogleHealthOptions> options,
    IOptions<WebhookOptions> webhookOptions,
    GoogleServiceAccountToken projectToken,
    IHostApplicationLifetime lifetime,
    ILogger<GoogleHealthWebhookRegistrationService> logger
) : BackgroundService
{
    public const string CallbackPath = "google-health";
    private static readonly TimeSpan RetryDelay = TimeSpan.FromSeconds(30);
    private const int Attempts = 4;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var started = new TaskCompletionSource();
        await using (lifetime.ApplicationStarted.Register(() => started.TrySetResult()))
        {
            await started.Task.WaitAsync(stoppingToken);
        }

        for (var attempt = 1; attempt <= Attempts && !stoppingToken.IsCancellationRequested; attempt++)
        {
            try
            {
                await EnsureSubscriber(stoppingToken);
                return;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Google Health webhook subscriber setup failed (attempt {Attempt}/{Attempts})", attempt, Attempts);
            }
            if (attempt < Attempts) await Task.Delay(RetryDelay, stoppingToken);
        }
    }

    public async Task EnsureSubscriber(CancellationToken ct)
    {
        var o = options.Value;
        var callbackUrl = webhookOptions.Value.CallbackUrl(CallbackPath);
        var subscriberUrl = GoogleHealthApiClient.SubscriberUrl(o);
        var auth = new AuthenticationHeaderValue("Bearer", await projectToken.Get(ct));

        using var list = new HttpRequestMessage(HttpMethod.Get, $"{GoogleHealthApiClient.BaseUrl}/projects/{Uri.EscapeDataString(o.ProjectNumber)}/subscribers");
        list.Headers.Authorization = auth;
        using var listed = await http.SendAsync(list, ct);
        listed.EnsureSuccessStatusCode();
        var subscribers = (await listed.Content.ReadFromJsonAsync<GoogleListSubscribersResponse>(GoogleHealthApiClient.Json, ct))?.Subscribers ?? [];
        var ours = subscribers.FirstOrDefault(s => s.Name?.EndsWith($"/subscribers/{o.SubscriberId}", StringComparison.Ordinal) == true);

        var body = new GoogleSubscriber(null, callbackUrl,
            [new GoogleSubscriberConfig([.. GoogleHealthApiClient.DataTypes], "MANUAL")],
            new GoogleEndpointAuthorization(o.WebhookAuthorization));

        HttpRequestMessage request;
        if (ours is null)
        {
            request = new HttpRequestMessage(HttpMethod.Post,
                $"{GoogleHealthApiClient.BaseUrl}/projects/{Uri.EscapeDataString(o.ProjectNumber)}/subscribers?subscriberId={Uri.EscapeDataString(o.SubscriberId)}");
        }
        else
        {
            // Always re-send the endpoint and secret: the secret is write-only, so we can't tell whether it changed.
            request = new HttpRequestMessage(HttpMethod.Patch, $"{subscriberUrl}?updateMask=endpointUri,subscriberConfigs,endpointAuthorization");
        }
        request.Content = JsonContent.Create(body, options: GoogleHealthApiClient.Json);
        request.Headers.Authorization = auth;
        using (request)
        using (var response = await http.SendAsync(request, ct))
        {
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Google refused the webhook subscriber for {CallbackUrl} with {Status}: {Body}",
                    callbackUrl, (int)response.StatusCode, await response.Content.ReadAsStringAsync(ct));
                response.EnsureSuccessStatusCode();
            }
        }
        logger.LogInformation("Google Health webhook subscriber {SubscriberId} is set up for {CallbackUrl}", o.SubscriberId, callbackUrl);
    }
}

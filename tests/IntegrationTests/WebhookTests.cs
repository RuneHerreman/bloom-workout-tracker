using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Strava;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

/// <summary>The public webhook ingress (/webhooks/*) and the Strava callback, through the real HTTP pipeline.</summary>
[Collection(PostgresCollection.Name)]
public class WebhookTests(PostgresFixture db)
{
    private const string VerifyToken = "test-verify-token";
    private const string PublicBaseUrl = "https://bloom.test";
    private const long SubscriptionId = 123;

    /// <summary>Stands in for Strava's push_subscriptions API so no test calls the internet.</summary>
    private sealed class FakeStravaSubscriptions : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var json = $$"""[{"id":{{SubscriptionId}},"callback_url":"{{PublicBaseUrl}}/webhooks/strava"}]""";
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(json, Encoding.UTF8, "application/json") });
        }
    }

    private BloomApiFactory WebhooksEnabled() => new(db, builder =>
    {
        builder.UseSetting("Strava:WebhooksEnabled", "true");
        builder.UseSetting("Strava:WebhookVerifyToken", VerifyToken);
        builder.UseSetting("Webhooks:PublicBaseUrl", PublicBaseUrl);
        builder.ConfigureTestServices(services =>
            services.AddHttpClient<StravaWebhookRegistrationService>().ConfigurePrimaryHttpMessageHandler(() => new FakeStravaSubscriptions()));
    });

    [SkippableFact]
    public async Task Webhook_health_answers_200_without_authentication_while_the_api_still_requires_it()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();

        var health = await client.GetAsync("/webhooks/health");
        var api = await client.GetAsync("/api/users/me");
        var workouts = await client.GetAsync("/api/logs/volume");

        Assert.Equal(HttpStatusCode.OK, health.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, api.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, workouts.StatusCode);
    }

    [SkippableFact]
    public async Task Webhook_requests_beyond_the_rate_limit_get_429()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();

        HttpStatusCode last = HttpStatusCode.OK;
        for (var i = 0; i < 61; i++)
            last = (await client.GetAsync("/webhooks/health")).StatusCode;

        Assert.Equal(HttpStatusCode.TooManyRequests, last);
    }

    [SkippableFact]
    public async Task Strava_callback_echoes_the_challenge_when_the_verify_token_matches()
    {
        db.SkipIfUnavailable();
        await using var factory = WebhooksEnabled();
        using var client = factory.NewClient();

        var response = await client.GetAsync($"/webhooks/strava?hub.mode=subscribe&hub.challenge=15f7d1a91c1f40f8a748fd134752feb3&hub.verify_token={VerifyToken}");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("15f7d1a91c1f40f8a748fd134752feb3", body.GetProperty("hub.challenge").GetString());
    }

    [SkippableTheory]
    [InlineData("subscribe", "abc", "wrong-token")]
    [InlineData("subscribe", "abc", "")]
    [InlineData("unsubscribe", "abc", VerifyToken)]
    public async Task Strava_callback_refuses_a_wrong_token_or_mode(string mode, string challenge, string token)
    {
        db.SkipIfUnavailable();
        await using var factory = WebhooksEnabled();
        using var client = factory.NewClient();

        var response = await client.GetAsync($"/webhooks/strava?hub.mode={mode}&hub.challenge={challenge}&hub.verify_token={token}");

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    [SkippableFact]
    public async Task Strava_callback_does_not_exist_while_webhooks_are_disabled()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();

        var get = await client.GetAsync($"/webhooks/strava?hub.mode=subscribe&hub.challenge=abc&hub.verify_token={VerifyToken}");
        var post = await client.PostAsJsonAsync("/webhooks/strava", new { object_type = "activity" });

        Assert.Equal(HttpStatusCode.NotFound, get.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, post.StatusCode);
    }

    [SkippableFact]
    public async Task Strava_event_post_answers_200_well_within_two_seconds_and_unknown_events_do_no_harm()
    {
        db.SkipIfUnavailable();
        await using var factory = WebhooksEnabled();
        using var client = factory.NewClient();
        var payload = new
        {
            object_type = "activity",
            object_id = 1360128428L,
            aspect_type = "create",
            updates = new Dictionary<string, string>(),
            owner_id = 134815L,
            subscription_id = 999999L,
            event_time = 1549560669L,
        };

        var watch = Stopwatch.StartNew();
        var response = await client.PostAsJsonAsync("/webhooks/strava", payload);
        watch.Stop();

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(2), $"took {watch.Elapsed}");
    }

    [SkippableFact]
    public async Task Startup_registers_the_subscription_with_strava_and_remembers_its_id()
    {
        db.SkipIfUnavailable();
        await using var factory = WebhooksEnabled();
        using var client = factory.NewClient(); // starts the host
        var state = factory.Services.GetRequiredService<IStravaWebhookState>();

        var deadline = DateTime.UtcNow.AddSeconds(10);
        while (state.SubscriptionId is null && DateTime.UtcNow < deadline)
            await Task.Delay(50);

        Assert.Equal(SubscriptionId, state.SubscriptionId);
    }

    [SkippableFact]
    public async Task Enabling_strava_webhooks_without_a_public_url_stops_the_app_from_starting()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db, builder =>
        {
            builder.UseSetting("Strava:WebhooksEnabled", "true");
            builder.UseSetting("Strava:WebhookVerifyToken", VerifyToken);
        });

        await Assert.ThrowsAnyAsync<Exception>(() => Task.Run(() => factory.NewClient()));
    }
}

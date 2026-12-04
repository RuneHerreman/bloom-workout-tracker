using System.Net;
using System.Text;
using Bloom.Infrastructure.Strava;
using Bloom.Infrastructure.Webhooks;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace UnitTests.Infrastructure.Strava;

public sealed class StravaWebhookRegistrationServiceTests
{
    private const string Callback = "https://bloom.example.ts.net:8443/webhooks/strava";

    private sealed class StubHandler(string listJson, HttpStatusCode createStatus = HttpStatusCode.Created, string createJson = "{\"id\":555}") : HttpMessageHandler
    {
        public List<(HttpMethod Method, string Body)> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add((request.Method, request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken)));
            var (status, json) = request.Method == HttpMethod.Get ? (HttpStatusCode.OK, listJson) : (createStatus, createJson);
            return new HttpResponseMessage(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
        }
    }

    private sealed class NoopLifetime : IHostApplicationLifetime
    {
        public CancellationToken ApplicationStarted => CancellationToken.None;
        public CancellationToken ApplicationStopping => CancellationToken.None;
        public CancellationToken ApplicationStopped => CancellationToken.None;
        public void StopApplication() { }
    }

    private static (StravaWebhookRegistrationService Service, StravaWebhookState State) Create(StubHandler handler)
    {
        var state = new StravaWebhookState();
        var service = new StravaWebhookRegistrationService(
            new HttpClient(handler),
            Options.Create(new StravaOptions { ClientId = "1", ClientSecret = "secret", WebhooksEnabled = true, WebhookVerifyToken = "verify-me" }),
            Options.Create(new WebhookOptions { PublicBaseUrl = "https://bloom.example.ts.net:8443/" }),
            state, new NoopLifetime(), NullLogger<StravaWebhookRegistrationService>.Instance);
        return (service, state);
    }

    [Fact]
    public async Task Creates_the_subscription_when_strava_has_none_and_remembers_its_id()
    {
        var handler = new StubHandler("[]");
        var (service, state) = Create(handler);

        var ok = await service.EnsureSubscribed(CancellationToken.None);

        Assert.True(ok);
        Assert.Equal(555, state.SubscriptionId);
        var post = Assert.Single(handler.Requests, r => r.Method == HttpMethod.Post);
        Assert.Contains("callback_url=" + Uri.EscapeDataString(Callback), post.Body);
        Assert.Contains("verify_token=verify-me", post.Body);
    }

    [Fact]
    public async Task Reuses_an_existing_subscription_for_our_callback_without_creating_another()
    {
        var handler = new StubHandler($$"""[{"id":321,"callback_url":"{{Callback}}"}]""");
        var (service, state) = Create(handler);

        await service.EnsureSubscribed(CancellationToken.None);

        Assert.Equal(321, state.SubscriptionId);
        Assert.DoesNotContain(handler.Requests, r => r.Method == HttpMethod.Post);
    }

    [Fact]
    public async Task Leaves_a_subscription_for_another_callback_alone()
    {
        var handler = new StubHandler("""[{"id":9,"callback_url":"https://elsewhere.example/webhooks/strava"}]""");
        var (service, state) = Create(handler);

        await service.EnsureSubscribed(CancellationToken.None);

        Assert.Null(state.SubscriptionId);
        Assert.DoesNotContain(handler.Requests, r => r.Method != HttpMethod.Get);
    }

    [Fact]
    public async Task Reports_failure_when_strava_refuses_the_subscription()
    {
        var (service, state) = Create(new StubHandler("[]", HttpStatusCode.BadRequest, "{}"));

        var ok = await service.EnsureSubscribed(CancellationToken.None);

        Assert.False(ok);
        Assert.Null(state.SubscriptionId);
    }
}

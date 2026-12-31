using System.Net;
using System.Text;
using Bloom.Infrastructure.Strava;
using Microsoft.Extensions.Options;

namespace UnitTests.Infrastructure.Strava;

public sealed class StravaActivitySourceTests
{
    private sealed class StubStrava(string activitiesJson, HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public List<string> Urls { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Urls.Add(request.RequestUri!.ToString());
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(activitiesJson, Encoding.UTF8, "application/json") });
        }
    }

    private static string Json(long id, string sportType) =>
        $$"""{"id":{{id}},"name":"A {{sportType}}","sport_type":"{{sportType}}","start_date":"2026-05-01T07:00:00Z","start_date_local":"2026-05-01T09:00:00Z","elapsed_time":1900,"moving_time":1800,"distance":5000.0}""";

    [Fact]
    public async Task Lists_activities_from_a_few_days_before_the_cursor_in_blooms_terms()
    {
        var stub = new StubStrava($"[{Json(1, "Ride")},{Json(2, "SomethingNew")}]");
        var source = new StravaActivitySource(new HttpClient(stub), Options.Create(new StravaOptions()), new StravaWebhookState(), new TestLogger<StravaActivitySource>());

        var pages = new List<IReadOnlyList<Bloom.Application.Contracts.Ports.SourceActivity>>();
        await foreach (var page in source.Activities("token", new DateTime(2026, 5, 1, 0, 0, 0, DateTimeKind.Utc)))
            pages.Add(page);

        var activities = Assert.Single(pages); // a short page is the last one
        Assert.Equal(["1", "2"], activities.Select(a => a.Id));
        Assert.Equal("Road Cycling", activities[0].Exercise);
        Assert.Equal(StravaSportTypes.Fallback, activities[1].Exercise);
        // 28 April: Monday's ride can be uploaded after Thursday's run was synced.
        Assert.Contains("after=1777334400", Assert.Single(stub.Urls));
    }

    [Fact]
    public async Task A_missing_track_is_empty_but_a_failed_request_throws_so_it_is_tried_again()
    {
        var activity = new Bloom.Application.Contracts.Ports.SourceActivity("1", "Run", "Outdoor Run", DateTime.UtcNow, 600, 600, 2000);
        StravaActivitySource Answering(HttpStatusCode status) =>
            new(new HttpClient(new StubStrava("{}", status)), Options.Create(new StravaOptions()), new StravaWebhookState(), new TestLogger<StravaActivitySource>());

        Assert.Empty(await Answering(HttpStatusCode.NotFound).GetTrack("token", activity));
        await Assert.ThrowsAsync<HttpRequestException>(() => Answering(HttpStatusCode.BadGateway).GetTrack("token", activity));
    }

    [Fact]
    public async Task Only_a_refused_refresh_is_null_an_outage_throws()
    {
        StravaActivitySource Answering(HttpStatusCode status) =>
            new(new HttpClient(new StubStrava("{}", status)), Options.Create(new StravaOptions()), new StravaWebhookState(), new TestLogger<StravaActivitySource>());

        Assert.Null(await Answering(HttpStatusCode.BadRequest).TryRefreshToken("stale"));
        await Assert.ThrowsAsync<HttpRequestException>(() => Answering(HttpStatusCode.BadGateway).TryRefreshToken("fine"));
    }
}

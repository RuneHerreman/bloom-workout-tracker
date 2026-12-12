using System.Net;
using System.Text;
using Bloom.Infrastructure.Strava;
using Microsoft.Extensions.Options;

namespace UnitTests.Infrastructure.Strava;

public sealed class StravaActivitySourceTests
{
    private sealed class StubStrava(string activitiesJson) : HttpMessageHandler
    {
        public List<string> Urls { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Urls.Add(request.RequestUri!.ToString());
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(activitiesJson, Encoding.UTF8, "application/json") });
        }
    }

    private static string Json(long id, string sportType) =>
        $$"""{"id":{{id}},"name":"A {{sportType}}","sport_type":"{{sportType}}","start_date":"2026-05-01T07:00:00Z","start_date_local":"2026-05-01T09:00:00Z","elapsed_time":1900,"moving_time":1800,"distance":5000.0}""";

    [Fact]
    public async Task Lists_activities_after_the_cursor_in_blooms_terms()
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
        Assert.Contains("after=1777593600", Assert.Single(stub.Urls));
    }
}

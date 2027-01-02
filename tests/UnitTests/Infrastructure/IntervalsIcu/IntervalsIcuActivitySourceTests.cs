using System.Net;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.IntervalsIcu;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Options;

namespace UnitTests.Infrastructure.IntervalsIcu;

public sealed class IntervalsIcuActivitySourceTests
{
    private sealed class StubApi(string json, HttpStatusCode status = HttpStatusCode.OK) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(request);
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") });
        }
    }

    private static readonly DateTime Start = new(2026, 12, 20, 9, 0, 0, DateTimeKind.Utc);

    private static IntervalsIcuActivitySource Source(HttpMessageHandler api) =>
        new(new HttpClient(api), Options.Create(new IntervalsIcuOptions { ClientId = "12", ClientSecret = "s", RedirectUri = "https://bloom.test/api/intervals-icu/callback" }),
            new TestLogger<IntervalsIcuActivitySource>());

    private static IntervalsIcuActivitySource Answering(string json, HttpStatusCode status = HttpStatusCode.OK) => Source(new StubApi(json, status));

    private static async Task<List<SourceActivity>> All(IntervalsIcuActivitySource source, DateTime? since = null)
    {
        var all = new List<SourceActivity>();
        await foreach (var page in source.Activities("token", since)) all.AddRange(page);
        return all;
    }

    private static SourceActivity Ride => new("i1", "Ride", "Road Cycling", Start, 3600, 3500, 30000);

    [Fact]
    public async Task Reads_an_activity_in_blooms_terms()
    {
        var ride = Assert.Single(await All(Answering("""
            [{"id":"i1","name":"Morning ride","type":"Ride","start_date":"2026-12-20T09:00:00Z","elapsed_time":3600,"moving_time":3500,
              "distance":30123.4,"icu_rpe":6,"average_heartrate":141,"calories":812,"source":"OAUTH_CLIENT","stream_types":["time","latlng","watts"]}]
            """)));

        Assert.Equal(new SourceActivity("i1", "Morning ride", "Road Cycling", Start, 3600, 3500, 30123.4, 6, "cycling", 141, 812, true), ride);
        Assert.Equal(DateTimeKind.Utc, ride.StartedAt.Kind);
    }

    [Fact]
    public async Task Leaves_out_strava_stubs_and_transitions()
    {
        var activities = await All(Answering("""
            [{"id":"1","source":"STRAVA","start_date_local":"2026-12-20T10:00:00"},
             {"id":"i2","type":"Transition","start_date":"2026-12-20T09:00:00Z","elapsed_time":90},
             {"id":"i3","type":"Run","start_date":"2026-12-20T09:00:00Z","elapsed_time":1800}]
            """));

        Assert.Equal("i3", Assert.Single(activities).Id);
    }

    [Fact]
    public async Task A_sync_reads_a_few_days_back_for_late_uploads()
    {
        var api = new StubApi("[]");
        await All(Source(api), Start);

        var request = Assert.Single(api.Requests);
        Assert.Contains("/athlete/0/activities?oldest=2026-12-17&", request.RequestUri!.ToString());
        Assert.Equal("Bearer token", request.Headers.Authorization!.ToString());
    }

    [Theory]
    [InlineData("""{"type":"latlng","data":[51.1,null,51.3],"data2":[4.1,null,4.3]}""")]
    [InlineData("""{"type":"latlng","data":[[51.1,4.1],null,[51.3,4.3]]}""")]
    public async Task Puts_the_streams_together_and_skips_samples_without_gps(string positions)
    {
        var track = await Answering($$"""
            [{"type":"time","data":[0,1,5]},{{positions}},{"type":"heartrate","data":[120,121,null]},{"type":"watts","data":[200,201,202]}]
            """).GetTrack("token", Ride);

        Assert.Equal(
            [new ActivityTrackPoint(Start, 51.1, 4.1, null, 120, null, 200), new ActivityTrackPoint(Start.AddSeconds(5), 51.3, 4.3, null, null, null, 202)],
            track);
    }

    [Fact]
    public async Task Positions_in_an_unknown_shape_are_an_error_not_a_ride_without_gps() =>
        await Assert.ThrowsAsync<InvalidDataException>(() =>
            Answering("""[{"type":"time","data":[0,1]},{"type":"latlng","data":[51.1,4.1]}]""").GetTrack("token", Ride));

    [Fact]
    public async Task No_track_is_empty_but_an_outage_throws_so_it_is_tried_again()
    {
        Assert.Empty(await Answering("{}", HttpStatusCode.NotFound).GetTrack("token", Ride));
        Assert.Empty(await Answering("""[{"type":"time","data":[0,1]}]""").GetTrack("token", Ride));
        await Assert.ThrowsAsync<HttpRequestException>(() => Answering("{}", HttpStatusCode.BadGateway).GetTrack("token", Ride));
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.Forbidden)]
    public async Task A_refused_token_asks_to_reconnect(HttpStatusCode status) =>
        await Assert.ThrowsAsync<ActivitySourceAccessRevokedException>(() => All(Answering("{}", status)));

    [Theory]
    [InlineData("ACTIVITY:READ", false)]
    [InlineData("WELLNESS:READ,ACTIVITY:WRITE", false)]
    [InlineData("WELLNESS:READ", true)]
    public async Task Connecting_gives_a_token_that_does_not_expire_and_notices_a_missing_permission(string scope, bool missing)
    {
        var account = await Answering($$$"""{"token_type":"Bearer","access_token":"abc","scope":"{{{scope}}}","athlete":{"id":"i42","name":"Alex"}}""").ExchangeCode("code");

        Assert.Equal(("i42", "Alex", "abc", missing), (account.ExternalAccountId, account.Name, account.Tokens.AccessToken, account.MissingPermissions));
        Assert.True(account.Tokens.ExpiresAt > DateTime.UtcNow.AddYears(100));
    }

    [Fact]
    public void Asks_to_read_activities_and_to_change_the_calendar() =>
        Assert.Equal("https://intervals.icu/oauth/authorize?client_id=12&redirect_uri=https%3A%2F%2Fbloom.test%2Fapi%2Fintervals-icu%2Fcallback&scope=ACTIVITY:READ,CALENDAR:WRITE&state=a%2Bb",
            Answering("").BuildAuthUrl("a+b"));

    [Theory]
    [InlineData("GravelRide", "Gravel Cycling", "cycling")]
    [InlineData("TrailRun", "Trail Run", "running")]
    [InlineData("SomethingNew", "Weight Training", "other")]
    public async Task Each_type_becomes_an_exercise_and_a_kind(string type, string exercise, string category)
    {
        var activity = await Answering($$"""{"id":"i1","type":"{{type}}","start_date":"2026-12-20T09:00:00Z","elapsed_time":60}""").GetActivity("token", "i1");

        Assert.Equal((exercise, category), (activity!.Exercise, activity.Category));
    }

    [Fact]
    public async Task An_api_key_is_tried_and_then_used_as_basic_auth()
    {
        var api = new StubApi("""{"athlete":{"id":"i42","name":"Alex"}}""");
        var account = await Source(api).AccountForKey("k3y");
        Assert.Equal(("i42", "Alex"), (account!.ExternalAccountId, account.Name));

        var list = new StubApi("[]");
        await foreach (var _ in Source(list).Activities(account.Tokens.AccessToken, null)) { }
        var expected = "Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes("API_KEY:k3y"));
        Assert.All(api.Requests.Concat(list.Requests), r => Assert.Equal(expected, r.Headers.Authorization!.ToString()));
    }

    [Fact]
    public async Task A_wrong_api_key_is_no_account() =>
        Assert.Null(await Answering("{}", HttpStatusCode.Unauthorized).AccountForKey("wrong"));
}

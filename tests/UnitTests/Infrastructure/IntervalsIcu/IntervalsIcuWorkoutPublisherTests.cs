using System.Net;
using System.Text;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Infrastructure.IntervalsIcu;
using Bloom.Shared.Exceptions;

namespace UnitTests.Infrastructure.IntervalsIcu;

public sealed class IntervalsIcuWorkoutPublisherTests
{
    private sealed class StubApi(params HttpStatusCode[] answers) : HttpMessageHandler
    {
        public List<(string Request, string? Auth, string Body)> Requests { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(($"{request.Method} {request.RequestUri!.PathAndQuery}", request.Headers.Authorization?.Scheme,
                request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancellationToken)));
            return new HttpResponseMessage(answers[Math.Min(Requests.Count, answers.Length) - 1]) { Content = new StringContent("""{"id": 176985547}""", Encoding.UTF8, "application/json") };
        }
    }

    private static readonly PlannedWorkout Ride = new("bloom-1", new DateOnly(2027, 1, 5), "Tempo", CardioDiscipline.Ride, [new PlannedWorkoutStep(null, TimeSpan.FromMinutes(30), 15)]);

    private static IntervalsIcuWorkoutPublisher Publisher(StubApi api) => new(new HttpClient(api));

    [Fact]
    public async Task A_new_ride_is_made_as_a_ride_on_its_day()
    {
        var api = new StubApi(HttpStatusCode.OK);

        Assert.Equal("176985547", await Publisher(api).Publish("api-key:k", Ride, null));

        var (request, auth, body) = Assert.Single(api.Requests);
        Assert.Equal(("POST /api/v1/athlete/0/events?upsertOnUid=true", "Basic"), (request, auth));
        var json = JsonDocument.Parse(body).RootElement;
        // OnelapFit only shows the type Ride.
        Assert.Equal("Ride", json.GetProperty("type").GetString());
        Assert.Equal("WORKOUT", json.GetProperty("category").GetString());
        Assert.Equal("2027-01-05T00:00:00", json.GetProperty("start_date_local").GetString());
        Assert.Equal("- Ride 30m", json.GetProperty("description").GetString());
        Assert.Equal("bloom-1", json.GetProperty("uid").GetString());
    }

    [Fact]
    public async Task A_known_ride_is_changed_and_made_again_when_it_was_deleted_there()
    {
        var api = new StubApi(HttpStatusCode.OK);
        await Publisher(api).Publish("token", Ride, "7");
        Assert.Equal(("PUT /api/v1/athlete/0/events/7", "Bearer"), (Assert.Single(api.Requests).Request, api.Requests[0].Auth));

        api = new StubApi(HttpStatusCode.NotFound, HttpStatusCode.OK);
        Assert.Equal("176985547", await Publisher(api).Publish("token", Ride, "7"));
        Assert.Equal(2, api.Requests.Count);
    }

    [Theory]
    [InlineData(HttpStatusCode.OK)]
    [InlineData(HttpStatusCode.NotFound)]
    public async Task Removing_is_fine_when_it_is_already_gone(HttpStatusCode status)
    {
        var api = new StubApi(status);
        await Publisher(api).Remove("token", "7");
        Assert.Equal("DELETE /api/v1/athlete/0/events/7", Assert.Single(api.Requests).Request);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized)]
    [InlineData(HttpStatusCode.Forbidden)]
    public async Task A_refusal_asks_to_connect_again(HttpStatusCode status) =>
        await Assert.ThrowsAsync<ActivitySourceAccessRevokedException>(() => Publisher(new StubApi(status)).Publish("token", Ride, null));

    [Fact]
    public async Task Another_failure_is_one() =>
        await Assert.ThrowsAsync<HttpRequestException>(() => Publisher(new StubApi(HttpStatusCode.InternalServerError)).Publish("token", Ride, null));

    [Fact]
    public void Steps_are_written_as_workout_text() => Assert.Equal(
        """
        - Warmup 10m 50-60% HR
        - Ride 1h2m30s 2:05/km Pace
        - Recovery 45s Z1 HR
        - Cooldown 2500mtr
        """.ReplaceLineEndings("\n"),
        IntervalsIcuWorkoutPublisher.Text(
        [
            new(SetMarker.WarmUp, TimeSpan.FromMinutes(10), 4, HeartRate: new PlannedHeartRate(1, 50, 60)),
            new(null, new TimeSpan(1, 2, 30), 30, PaceSeconds: 125),
            new(SetMarker.Recovery, TimeSpan.FromSeconds(45), 0.3m, HeartRate: new PlannedHeartRate(1)),
            new(SetMarker.CoolDown, null, 2.5m),
        ]));
}

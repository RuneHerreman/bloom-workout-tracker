using System.IO.Compression;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Routes;

/// <summary>Fetching, keeping and showing the weather of activities (#94).</summary>
public sealed class RouteWeatherTests : ApplicationTestBase
{
    private sealed class StubWeather : IWeatherProvider
    {
        public List<(double Lat, double Lon, DateTime At)> Asked { get; } = [];
        public WeatherLookup Answer { get; set; } = new(true, RouteWeather.Create(18, 16, 70, 4, 225, 0));

        public Task<WeatherLookup> At(double latitude, double longitude, DateTime atUtc, CancellationToken ct = default)
        {
            Asked.Add((latitude, longitude, atUtc));
            return Task.FromResult(Answer);
        }
    }

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private readonly User _user = User.Create("runner@example.com", "runner", "hash", "Ru", "Nner", 70m, 180, 4, new DateOnly(1990, 1, 1));
    private readonly StubWeather _weather = new();
    private readonly Clock _clock = new();

    private FetchRouteWeather Job() => new(UnitOfWork, _weather, _clock, CreateLogger<FetchRouteWeather>());

    private static string GzipBase64(string xml)
    {
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal, leaveOpen: true)) gz.Write(Encoding.UTF8.GetBytes(xml));
        return Convert.ToBase64String(ms.ToArray());
    }

    private async Task<Guid> Logged(string exercise = "Outdoor Run", string? gpx = null, bool withFile = true)
    {
        await UserRepository.Save(_user);
        var run = Exercise.Create(exercise, "Cardio.", ExerciseType.Cardio, ["Legs"]);
        await ExerciseRepository.Save(run);
        var created = await new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(_user.Id), CreateLogger<CreateLoggedWorkout>(), Routes)
            .Execute(new CreateLoggedWorkoutInput("Morning", [new LoggedExerciseInput(run.Id.Value, 0,
                [new LoggedSetInput("Cardio", 0, TimeSpan.FromHours(1), 10m, "Km", null, null, null, null)],
                withFile ? GzipBase64(gpx ?? RouteAnalyzerTests.Fixture) : null)], LoggedAt: new DateTime(2026, 5, 3, 7, 30, 0, DateTimeKind.Utc)));
        return created.LoggedWorkoutId;
    }

    private async Task<ActivityRoute> RouteOf(Guid workoutId) => (await ActivityRouteRepository.ByWorkout(EntityId.New<Bloom.Domain.LoggedWorkouts.LoggedWorkoutId>(workoutId))).Value;

    private Task<GetRouteStreamsOutput> Streams(Guid workoutId) =>
        new GetRouteStreams(UnitOfWork, StubCurrentUser.With(_user.Id), Routes, _clock).Execute(new GetRouteStreamsInput(workoutId));

    [Fact]
    public async Task An_outdoor_activity_gets_the_weather_of_its_start_stored_and_shown_once()
    {
        var id = await Logged();

        Assert.Equal(1, await Job().Process(100, default));
        _clock.Now = _clock.Now.AddDays(1);
        Assert.Equal(0, await Job().Process(100, default));

        var asked = Assert.Single(_weather.Asked);
        var route = await RouteOf(id);
        Assert.Equal((route.Streams!.Lat[0], route.Streams.Lon[0], route.Stats!.StartedAtUtc!.Value), asked);
        Assert.Equal(_weather.Answer.Weather, route.Weather);
        var shown = (await Streams(id)).Weather!;
        Assert.Equal((18d, 16d, 225d), (shown.TemperatureC, shown.ApparentTemperatureC, shown.WindFromDeg));
    }

    [Theory]
    [InlineData("Treadmill")]
    [InlineData("Indoor Cycling")]
    [InlineData("Virtual Run")]
    public async Task Indoors_nothing_is_asked(string exercise)
    {
        await Logged(exercise);

        await Job().Process(100, default);

        Assert.Empty(_weather.Asked);
    }

    [Fact]
    public async Task Without_gps_or_a_clock_nothing_is_asked()
    {
        await Logged(withFile: false);
        await Logged(gpx: "<gpx><trk><trkseg><trkpt lat=\"50\" lon=\"4\"/><trkpt lat=\"50.01\" lon=\"4\"/></trkseg></trk></gpx>");

        await Job().Process(100, default);

        Assert.Empty(_weather.Asked);
    }

    [Fact]
    public async Task With_the_provider_down_the_activity_is_saved_and_the_weather_fetched_later()
    {
        _weather.Answer = new WeatherLookup(false, null);
        var id = await Logged();
        await Logged();

        await Job().Process(100, default);

        Assert.Single(_weather.Asked); // one failure ends the run
        Assert.Equal(RouteStatus.Processed, (await RouteOf(id)).Status);

        _weather.Answer = new WeatherLookup(true, RouteWeather.Create(5, 2, 90, 6, 10, 1));
        _clock.Now = _clock.Now + FetchRouteWeather.RetryAfter + TimeSpan.FromMinutes(1);
        Assert.Equal(2, await Job().Process(100, default));
        Assert.Equal(5, (await RouteOf(id)).Weather!.TemperatureC);
    }

    [Fact]
    public async Task With_cardio_off_nothing_is_asked_or_shown_and_stored_weather_is_kept()
    {
        var id = await Logged();
        await Job().Process(100, default);
        await Logged();
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });

        _clock.Now = _clock.Now.AddDays(1);
        await Job().Process(100, default);

        Assert.Single(_weather.Asked);
        Assert.Null((await Streams(id)).Weather);
        Assert.NotNull((await RouteOf(id)).Weather);
    }

    [Fact]
    public async Task A_new_file_forgets_the_weather_of_the_old_one()
    {
        var id = await Logged();
        await Job().Process(100, default);
        var route = await RouteOf(id);

        route.MarkProcessed("other", _clock.Now.UtcDateTime, route.Stats!, route.Polyline!, route.Streams!);

        Assert.Null(route.Weather);
        Assert.Null(route.WeatherLookedUpAt);
    }
}

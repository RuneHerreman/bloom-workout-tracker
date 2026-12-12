using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;

namespace UnitTests.Application.ActivitySources;

public sealed class ActivityWorkoutMapperTests : ActivitySourceTestBase
{
    private ActivityWorkoutMapper Mapper() => new(ExerciseRepository, CreateLogger<ActivityWorkoutMapper>());

    [Theory]
    [InlineData(7.0, 7)]
    [InlineData(6.6, 7)]
    [InlineData(6.4, 6)]
    [InlineData(1.0, 1)]
    [InlineData(10.0, 10)]
    public async Task Perceived_exertion_becomes_the_rounded_session_rpe(double exertion, int expected)
    {
        var input = await Mapper().Map("test", Activity() with { PerceivedExertion = exertion }, []);

        Assert.Equal(expected, input!.SessionRpe);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(0.0)]
    [InlineData(-3.0)]
    [InlineData(10.6)]
    [InlineData(double.NaN)]
    public async Task Missing_or_out_of_range_exertion_leaves_the_rpe_empty(double? exertion)
    {
        var input = await Mapper().Map("test", Activity() with { PerceivedExertion = exertion }, []);

        Assert.NotNull(input);
        Assert.Null(input.SessionRpe);
    }

    [Fact]
    public async Task An_activity_without_distance_still_makes_a_valid_set()
    {
        var input = await Mapper().Map("test", Activity() with { DistanceMeters = 0 }, []);

        Assert.NotEmpty(input!.Exercises.Select(e => e.ToLoggedExercise()).ToList()); // threw when the stand-in distance rounded to 0
    }

    [Fact]
    public async Task External_id_is_the_source_and_its_activity_id()
    {
        var input = await Mapper().Map("garmin", Activity(), []);

        Assert.Equal("garmin:" + ActivityId, input!.ExternalId);
    }

    [Fact]
    public async Task An_exercise_missing_from_the_catalog_is_skipped()
    {
        Assert.Null(await Mapper().Map("test", Activity(exercise: "Underwater Basket Weaving"), []));
    }

    [Fact]
    public async Task The_track_with_heart_rate_cadence_and_power_becomes_the_route()
    {
        var start = new DateTime(2026, 11, 1, 7, 0, 0, DateTimeKind.Utc);
        ActivityTrackPoint[] track =
        [
            new(start, 50.0, 4.0, 10, 140, 80, 200),
            new(start.AddSeconds(30), 50.001, 4.0, 12, 150, 82, 210),
            new(start.AddSeconds(60), 50.002, 4.0, 11, 160, 84, 220),
        ];

        var input = await Mapper().Map("test", Activity(start: start), track);

        var analysis = RouteAnalyzer.Analyze(TrackParser.Parse(TrackPayload.ToXml(input!.Exercises[0].GpxData!)));
        Assert.Equal(150, analysis.Stats.AvgHr);
        Assert.Equal(160, analysis.Stats.MaxHr);
        Assert.Equal(82, analysis.Stats.AvgCadence);
        Assert.Equal(210, analysis.Stats.AvgPowerW);
        Assert.Equal(60, analysis.Stats.ElapsedSeconds);
    }
}

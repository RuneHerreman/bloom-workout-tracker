using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Bloom.Application.Strava;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Strava;

public sealed class StravaActivityMapperTests : ApplicationTestBase
{
    private async Task<StravaActivityMapper> NewMapper()
    {
        await ExerciseRepository.Save(Exercise.Create("Outdoor Run", "A run outside.", ExerciseType.Cardio, ["Legs"]));
        return new StravaActivityMapper(ExerciseRepository, CreateLogger<StravaActivityMapper>());
    }

    private static StravaActivityResult Activity(double? perceivedExertion) =>
        new(42, "Morning run", "Run", new DateTime(2026, 11, 1, 7, 0, 0, DateTimeKind.Utc), 1900, 1800, 5000f, perceivedExertion);

    [Theory]
    [InlineData(7.0, 7)]
    [InlineData(6.6, 7)]
    [InlineData(6.4, 6)]
    [InlineData(1.0, 1)]
    [InlineData(10.0, 10)]
    public async Task Map_WithPerceivedExertion_ShouldBecomeTheRoundedSessionRpe(double exertion, int expected)
    {
        var input = await (await NewMapper()).Map(Activity(exertion), null);

        Assert.Equal(expected, input!.SessionRpe);
    }

    [Fact]
    public async Task Map_WithoutPerceivedExertion_ShouldLeaveSessionRpeNull()
    {
        var input = await (await NewMapper()).Map(Activity(null), null);

        Assert.Null(input!.SessionRpe);
    }

    [Theory]
    [InlineData(0.0)]
    [InlineData(-3.0)]
    [InlineData(10.6)]
    [InlineData(11.0)]
    [InlineData(double.NaN)]
    public async Task Map_WithOutOfRangePerceivedExertion_ShouldIgnoreIt(double exertion)
    {
        var input = await (await NewMapper()).Map(Activity(exertion), null);

        Assert.NotNull(input);
        Assert.Null(input.SessionRpe);
    }

    [Fact]
    public async Task Map_WithSensorStreams_ShouldPutHeartRateCadenceAndPowerInTheGpxForRouteProcessing()
    {
        var streams = new StravaActivityStreamsResult(
            [[50.0, 4.0], [50.001, 4.0], [50.002, 4.0]], [10, 12, 11], [0, 30, 60],
            HeartRate: [140, 150, 160], Cadence: [80, 82, 84], Watts: [200, 210, 220]);

        var input = await (await NewMapper()).Map(Activity(null), streams);

        var gpx = input!.Exercises[0].GpxData!;
        var analysis = RouteAnalyzer.Analyze(TrackParser.Parse(TrackPayload.ToXml(gpx)));
        Assert.Equal(150, analysis.Stats.AvgHr);
        Assert.Equal(160, analysis.Stats.MaxHr);
        Assert.Equal(82, analysis.Stats.AvgCadence);
        Assert.Equal(210, analysis.Stats.AvgPowerW);
        Assert.Equal(60, analysis.Stats.ElapsedSeconds);
    }
}

using System.Text.Json;
using Bloom.Application.Body;

namespace UnitTests.Application.Body;

/// <summary>
/// The same cases as <c>frontend/bloom/src/utils/bodyMath.test.ts</c> ("weight trend fixtures shared with the server"),
/// generated from the TypeScript maths: the chart and the expenditure estimate can't drift apart.
/// </summary>
public sealed class WeightTrendTests
{
    private sealed record Point(int Day, double Kg);
    private sealed record Rate(double KgPerWeek, double PctPerWeek);
    private sealed record Case(string Name, List<Point> Points, List<double> Trend, Rate? Rate);
    private sealed record Fixture(double Alpha, List<Case> Cases);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static readonly Fixture Shared = JsonSerializer.Deserialize<Fixture>(
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "weight-trend.json")), Json)!;

    public static TheoryData<string> Cases() => new(Shared.Cases.Select(c => c.Name));

    [Fact]
    public void Uses_the_same_smoothing_as_the_frontend() => Assert.Equal(WeightTrend.Alpha, Shared.Alpha);

    [Theory]
    [MemberData(nameof(Cases))]
    public void Gives_the_same_trend_and_rate_as_the_frontend(string name)
    {
        var c = Shared.Cases.Single(x => x.Name == name);
        var points = c.Points.Select(p => new WeighIn(p.Day, p.Kg)).ToList();

        var trend = WeightTrend.Trend(points);
        Assert.Equal(c.Trend.Count, trend.Count);
        for (var i = 0; i < trend.Count; i++)
            Assert.Equal(c.Trend[i], trend[i], 5);

        var rate = WeightTrend.WeeklyRate(points);
        if (c.Rate is null) Assert.Null(rate);
        else
        {
            Assert.NotNull(rate);
            Assert.Equal(c.Rate.KgPerWeek, rate.Value.KgPerWeek, 5);
            Assert.Equal(c.Rate.PctPerWeek, rate.Value.PctPerWeek, 5);
        }
    }
}

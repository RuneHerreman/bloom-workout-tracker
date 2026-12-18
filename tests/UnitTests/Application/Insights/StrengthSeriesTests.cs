using Bloom.Application.Contracts;
using Bloom.Application.Insights;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;

namespace UnitTests.Application.Insights;

/// <summary>Which sets make up a lift's strength series for insights (#251).</summary>
public sealed class StrengthSeriesTests
{
    private static readonly Guid Squat = Guid.NewGuid();
    private static readonly DateOnly Start = new(2026, 6, 1);

    private static TrainingSetData Set(int day, double kg, int reps, int? rir) =>
        new(Guid.NewGuid(), Start.AddDays(day).ToDateTime(new TimeOnly(18, 0), DateTimeKind.Utc), Squat, ExerciseType.Strength, null,
            reps, rir, new WeightData { Value = (decimal)kg }, null, null);

    private static Dictionary<DateOnly, double> Series(IEnumerable<TrainingSetData> sets) => GetAssociations.StrengthByBand(sets)[Squat].Single();

    private static double Estimate(double kg, int reps, int rir) => Math.Log((double)InsightSeries.E1rm((decimal)kg, reps, rir));

    /// <summary>Eight days with a set at RIR 2, so that RIR counts as logged.</summary>
    private static IEnumerable<TrainingSetData> Logged(int days = 8) => Enumerable.Range(0, days).Select(d => Set(d, 100, 5, 2));

    [Fact]
    public void A_set_at_RIR_1_beats_a_heavier_looking_estimate_from_a_set_at_RIR_5()
    {
        // 90 x 5 with 5 in reserve is estimated higher than 100 x 3 with 1 in reserve, but isn't close to failure.
        Assert.True(Estimate(90, 5, 5) > Estimate(100, 3, 1));
        var series = Series([.. Logged(), Set(20, 90, 5, 5), Set(20, 100, 3, 1)]);

        Assert.Equal(Estimate(100, 3, 1), series[Start.AddDays(20)], 9);
    }

    [Fact]
    public void A_day_with_only_sets_far_from_failure_is_left_out_where_RIR_is_logged()
    {
        var series = Series([.. Logged(), Set(20, 80, 5, 5), Set(21, 100, 5, null)]);

        Assert.DoesNotContain(Start.AddDays(20), series.Keys);
        Assert.DoesNotContain(Start.AddDays(21), series.Keys);
        Assert.Equal(8, series.Count);
    }

    [Fact]
    public void Where_RIR_is_rarely_logged_every_set_counts()
    {
        // Six days with RIR, and the one below makes seven: one short of enough.
        var series = Series([.. Logged(6), Set(20, 80, 5, 5), Set(21, 100, 5, null)]);

        Assert.Equal(Estimate(80, 5, 5), series[Start.AddDays(20)], 9);
        Assert.Equal(8, series.Count);
    }

    [Theory]
    [InlineData(GetAssociations.MinBandDays, 2)]
    [InlineData(GetAssociations.MinBandDays - 1, 1)]
    public void A_lift_splits_into_heavy_and_light_sets_only_when_each_has_enough_days(int lightDays, int series)
    {
        // Heavy triples every other day, light tens on the days between (#315).
        var sets = Enumerable.Range(0, GetAssociations.MinBandDays).Select(i => Set(2 * i, 100, 3, null))
            .Concat(Enumerable.Range(0, lightDays).Select(i => Set(2 * i + 1, 75, 10, null)));
        var bands = GetAssociations.StrengthByBand(sets)[Squat];

        Assert.Equal(series, bands.Count);
        Assert.Equal(GetAssociations.MinBandDays + lightDays, bands.SelectMany(b => b.Keys).Distinct().Count());
        if (series == 2) Assert.All(bands[1], d => Assert.Equal(Estimate(75, 10, 0), d.Value, 9));
    }
}

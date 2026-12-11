using Bloom.Application.Insights;

namespace UnitTests.Application.Insights;

/// <summary>The insight engine (#90) on made-up data of which the truth is known.</summary>
public sealed class InsightEngineTests
{
    private static readonly DateOnly Start = new(2026, 1, 5);

    /// <summary>One made-up person: a few lifts, trained every 2 to 3 days, with ten things that might matter.</summary>
    /// <param name="Effect">The real effect of HRV above normal, in ln.</param>
    /// <param name="Progress">Strength gained per day, in ln.</param>
    /// <param name="Memory">How much of a day's form carries over to the next session.</param>
    private sealed record Person(int Days = 40, double Effect = 0, double Progress = 0, double Memory = 0, int Lifts = 2)
    {
        public EngineResult Run(int seed)
        {
            var random = new Random(seed);
            double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());

            List<DateOnly> dates = [Start];
            while (dates.Count < Days) dates.Add(dates[^1].AddDays(random.Next(2, 4)));

            // HRV comes in stretches of weeks above or below normal, like a 7-day mean does.
            var hrv = new Dictionary<DateOnly, double>();
            var above = random.Next(2);
            foreach (var d in dates)
            {
                if (random.NextDouble() < 0.3) above = 1 - above;
                hrv[d] = above;
            }

            // Form on the day is shared by every lift.
            double form = 0;
            var shared = dates.ToDictionary(d => d, _ => form = Memory * form + Normal() * 0.012);
            var lifts = Enumerable.Range(0, Lifts).Select(l => new PerformanceSeries(dates.Where((_, i) => Lifts == 1 || (i + l) % 3 != 0).ToDictionary(d => d,
                d => 4.6 + l + Progress * (d.DayNumber - Start.DayNumber) + Effect * hrv[d] + shared[d] + Normal() * 0.015))).ToList();

            List<Predictor> predictors =
            [
                new("Hrv", PredictorKind.Grouped, hrv),
                new("Later", PredictorKind.Grouped, dates.ToDictionary(d => d, _ => (double)random.Next(2))),
                .. Enumerable.Range(0, 4).Select(i => new Predictor($"Item{i}", PredictorKind.Slope, dates.ToDictionary(d => d, _ => (double)random.Next(1, 6)))),
                .. Enumerable.Range(0, 2).Select(i => new Predictor($"Sleep{i}", PredictorKind.Slope, dates.ToDictionary(d => d, _ => 7 + Normal()))),
                // Things that creep up over the months, as strength does.
                .. Enumerable.Range(0, 2).Select(i => new Predictor($"Creeping{i}", PredictorKind.Slope, dates.ToDictionary(d => d, d => (d.DayNumber - Start.DayNumber) / 20.0 + Normal() * 0.3))),
            ];
            return InsightEngine.Find([(new Outcome("Strength", lifts), predictors)]);
        }
    }

    private static readonly double FourPercent = Math.Log(1.04);

    [Fact]
    public void A_real_effect_is_found_with_an_interval_around_it()
    {
        var result = new Person(Effect: FourPercent, Lifts: 1).Run(1);

        var found = Assert.Single(result.Associations, a => a.Predictor == "Hrv");
        Assert.InRange(FourPercent, found.Low, found.High);
        Assert.True(found.Low < found.Effect && found.Effect < found.High);
        Assert.Equal(40, found.Days);
        Assert.InRange(found.GroupDays!.Value, InsightEngine.MinGroupDays, 32);
        Assert.Equal(Start, found.From);
    }

    [Fact]
    public void Real_effects_are_mostly_found_and_not_exaggerated()
    {
        var runs = Enumerable.Range(0, 200).Select(seed => new Person(Effect: FourPercent).Run(seed))
            .Where(r => r.Tested == 10).ToList();
        var found = runs.SelectMany(r => r.Associations.Where(a => a.Predictor == "Hrv")).ToList();

        Assert.True(found.Count > runs.Count * 0.8, $"found {found.Count} of {runs.Count}");
        Assert.InRange(found.Average(a => a.Effect), FourPercent * 0.9, FourPercent * 1.15);
        var covered = found.Count(a => a.Low <= FourPercent && FourPercent <= a.High) / (double)found.Count;
        Assert.True(covered > 0.85, $"{covered:P0} of the intervals contain the effect");
    }

    [Theory]
    [InlineData(40, 0)]
    [InlineData(100, 0)]
    [InlineData(24, 0)]
    [InlineData(60, 0.4)] // A good day tends to be followed by another.
    public void Without_an_effect_fewer_than_1_in_10_people_get_an_insight(int days, double memory)
    {
        var fooled = Enumerable.Range(0, 1000).Count(seed => new Person(days, Memory: memory).Run(seed).Associations.Count > 0);
        Assert.True(fooled < 100, $"{fooled} of 1000");
    }

    [Theory]
    [InlineData(0.0015)]
    [InlineData(-0.0015)]
    public void Steady_progress_is_no_effect_not_even_of_what_progresses_along(double progress)
    {
        Assert.Empty(new Person(60, Progress: progress).Run(7).Associations);
        var fooled = Enumerable.Range(0, 300).Count(seed => new Person(60, Progress: progress).Run(seed).Associations.Count > 0);
        Assert.True(fooled < 30, $"{fooled} of 300");
    }

    [Theory]
    [InlineData(12)]
    [InlineData(19)]
    public void Too_few_training_days_test_nothing(int days)
    {
        var result = new Person(days, Effect: 0.2).Run(1);
        Assert.Equal((0, days), (result.Tested, result.MostDays));
        Assert.Empty(result.Associations);
    }

    [Fact]
    public void A_group_of_seven_days_is_too_small()
    {
        var dates = Enumerable.Range(0, 40).Select(i => Start.AddDays(i * 2)).ToList();
        EngineResult Run(int inGroup) => InsightEngine.Find([(
            new Outcome("Strength", [new PerformanceSeries(dates.Select((d, i) => (d, i)).ToDictionary(x => x.d, x => x.i % 5 == 0 ? 4.8 : 4.6 + x.i % 3 * 0.01))]),
            [new Predictor("Hrv", PredictorKind.Grouped, dates.Select((d, i) => (d, i)).ToDictionary(x => x.d, x => x.i % 5 == 0 && x.i < inGroup * 5 ? 1d : 0))])]);

        Assert.Equal((0, 1), (Run(7).Tested, Run(8).Tested));
    }

    [Fact]
    public void A_sure_but_tiny_effect_is_not_worth_mentioning()
    {
        // Far more days than anyone has: certain, but a tenth of the day-to-day spread.
        var random = new Random(3);
        var dates = Enumerable.Range(0, 6000).Select(i => Start.AddDays(i)).ToList();
        EngineResult Run(double effect) => InsightEngine.Find([(
            new Outcome("Strength", [new PerformanceSeries(dates.ToDictionary(d => d, d => effect * (d.DayNumber % 2) + (random.NextDouble() - 0.5) * 0.1))]),
            [new Predictor("Hrv", PredictorKind.Grouped, dates.ToDictionary(d => d, d => (double)(d.DayNumber % 2)))])]);

        Assert.Empty(Run(0.003).Associations);
        Assert.Single(Run(0.012).Associations);
    }

    [Fact]
    public void The_same_data_gives_the_same_insights() =>
        Assert.Equivalent(new Person(Effect: FourPercent).Run(5).Associations, new Person(Effect: FourPercent).Run(5).Associations, strict: true);
}

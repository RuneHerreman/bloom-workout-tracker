using Bloom.Application.Health;
using Bloom.Application.Insights;

namespace UnitTests.Application.Insights;

/// <summary>HRV as how far it is from normal instead of above it or not (#248), on made-up people.</summary>
[Trait("Category", "Simulation")]
public sealed class ContinuousHrvTests
{
    private static readonly DateOnly Start = new(2026, 1, 5);
    private const int People = 200;
    /// <summary>In these people a small drop already weakens a lift: from half the range the readiness card calls normal.</summary>
    private static readonly ReadinessOptions HalfRange = new(SwcFactor: 0.5);

    /// <summary>One person's training days: how far HRV was from normal then, what readiness said, and a lift.</summary>
    /// <param name="BelowEffect">What a day with HRV below normal does to the lift, in ln.</param>
    /// <param name="PerPercent">What each percent of HRV against normal does to the lift, in ln.</param>
    private sealed record Person(double BelowEffect = 0, double PerPercent = 0)
    {
        public Dictionary<DateOnly, double> VsNormal { get; } = [];
        public Dictionary<DateOnly, double> Above { get; } = [];
        private readonly Dictionary<DateOnly, double> _lift = [];

        public Person Live(int seed)
        {
            var random = new Random(seed);
            double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());

            // HRV every morning, in ln: stretches of good and bad weeks with daily noise on top.
            double level = 0;
            List<Reading> readings = [];
            for (var day = -60; day < 190; day++)
            {
                level = 0.9 * level + Normal() * 0.05;
                readings.Add(new Reading(Start.AddDays(day), 4.1 + level + Normal() * 0.08));
            }

            for (var date = Start; VsNormal.Count < 60; date = date.AddDays(random.Next(2, 4)))
            {
                var now = ReadinessMath.Assess(readings.Where(r => r.Date <= date), date, HalfRange);
                var percent = (now.Week!.Value - now.Mean!.Value) * 100;
                VsNormal[date] = percent;
                Above[date] = now.State == SignalState.Above ? 1 : 0;
                _lift[date] = 4.6 + (now.State == SignalState.Below ? BelowEffect : 0) + PerPercent * percent + Normal() * 0.018;
            }
            return this;
        }

        public Association? Find(PredictorKind kind) => InsightEngine.Find([(
            new Outcome("Strength", [new PerformanceSeries(_lift)]),
            [new Predictor("Hrv", kind, kind == PredictorKind.Slope ? VsNormal : Above)])]).Associations.SingleOrDefault();
    }

    [Fact]
    public void Weaker_with_hrv_below_normal_is_found_where_above_or_not_misses_it()
    {
        var people = Enumerable.Range(0, People).Select(seed => new Person(BelowEffect: -0.035).Live(seed)).ToList();

        var continuous = people.Count(p => p.Find(PredictorKind.Slope) is { Effect: > 0 });
        var aboveOrNot = people.Count(p => p.Find(PredictorKind.Grouped) is not null);

        Assert.True(continuous > People * 0.6, $"continuous found {continuous} of {People}");
        Assert.True(aboveOrNot < continuous / 2, $"above or not found {aboveOrNot}, continuous {continuous}");
    }

    [Fact]
    public void A_linear_effect_is_within_its_interval_for_9_in_10_people()
    {
        const double perPercent = 0.003;
        var found = Enumerable.Range(0, People).Select(seed => new Person(PerPercent: perPercent).Live(seed).Find(PredictorKind.Slope))
            .OfType<Association>().ToList();

        // Nearly everyone has to be found, or the intervals looked at would be a picked lot.
        Assert.True(found.Count > People * 0.95, $"found {found.Count} of {People}");
        var covered = found.Count(a => a.Low <= perPercent && perPercent <= a.High);
        Assert.True(covered >= found.Count * 0.9, $"{covered} of {found.Count} intervals contain the effect");
    }

    [Fact]
    public void Without_an_effect_fewer_than_1_in_10_people_get_an_insight()
    {
        var fooled = Enumerable.Range(0, 1000).Count(seed => new Person().Live(seed).Find(PredictorKind.Slope) is not null);
        Assert.True(fooled < 100, $"{fooled} of 1000");
    }
}

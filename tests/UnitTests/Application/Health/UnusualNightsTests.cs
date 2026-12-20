using Bloom.Application.Health;

namespace UnitTests.Application.Health;

public sealed class UnusualNightsTests
{
    private static readonly DateOnly Last = new(2026, 12, 10);

    /// <param name="value">By days ago; null = no reading.</param>
    private static List<Reading> Series(int days, Func<int, double?> value) =>
        [.. Enumerable.Range(0, days).Reverse().Where(ago => value(ago) is not null).Select(ago => new Reading(Last.AddDays(-ago), value(ago)!.Value))];

    private static List<Reading> Heart(int highNights, int days = 45) => Series(days, ago => ago < highNights ? 62 : 50 + ago % 3);
    private static List<Reading> Breathing(int highNights, int days = 45) => Series(days, ago => ago < highNights ? 18 : 14 + ago % 3 * 0.2);

    private static IReadOnlyList<NightSignal> Find(List<Reading> heart, List<Reading> breathing) =>
        UnusualNights.Find(new Dictionary<NightSignal, List<Reading>> { [NightSignal.RestingHr] = heart, [NightSignal.RespiratoryRate] = breathing }, Last);

    [Fact]
    public void Two_signals_high_two_nights_in_a_row_are_unusual() =>
        Assert.Equal([NightSignal.RestingHr, NightSignal.RespiratoryRate], Find(Heart(2), Breathing(2)));

    [Theory]
    [InlineData(2, 0)] // One signal.
    [InlineData(1, 1)] // Two signals, one night.
    [InlineData(2, 1)]
    public void Less_than_that_is_nothing(int heart, int breathing) => Assert.Empty(Find(Heart(heart), Breathing(breathing)));

    [Fact]
    public void Lower_than_usual_is_nothing() =>
        Assert.Empty(Find(Series(45, ago => ago < 2 ? 38 : 50 + ago % 3), Series(45, ago => ago < 2 ? 10 : 14 + ago % 3 * 0.2)));

    [Theory]
    [InlineData(31, false)] // 29 nights before the two.
    [InlineData(32, true)]
    public void A_signal_needs_30_nights_of_baseline(int days, bool found) =>
        Assert.Equal(found, Find(Heart(2), Breathing(2, days)).Count > 0);

    [Fact]
    public void A_flat_baseline_does_not_make_the_smallest_change_unusual() =>
        Assert.Empty(Find(Series(45, ago => ago < 2 ? 52 : 50), Series(45, ago => ago < 2 ? 14.5 : 14)));

    // The two numbers on /methods (UnusualNightsSection.tsx): nothing changes, and Bloom still speaks up.
    [Theory]
    [InlineData(0.0, 0.0, 0.02)] // Once in 50 years.
    [InlineData(0.5, 0.5, 0.99)] // Once a year.
    public void False_alarms_for_people_with_no_change_are_rare(double between, double nightToNight, double expected)
    {
        var perYear = FalseAlarmsPerYear(between, nightToNight, people: 400);
        Assert.Equal(expected, Math.Round(perYear, 2));
    }

    /// <summary>Simulated people whose resting heart rate, breathing rate and skin temperature only vary by chance.</summary>
    /// <param name="between">Correlation between the signals on one night.</param>
    /// <param name="nightToNight">Correlation of a signal with itself the night before.</param>
    private static double FalseAlarmsPerYear(double between, double nightToNight, int people)
    {
        var random = new Random(324);
        double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());

        (NightSignal Signal, double Mean, double Sd, int Decimals)[] kinds =
            [(NightSignal.RestingHr, 55, 2.5, 0), (NightSignal.RespiratoryRate, 15, 0.6, 1), (NightSignal.SkinTemperature, 0, 0.3, 2)];
        const int lead = UnusualNights.BaselineNights + 1;
        var alarms = 0;
        for (var person = 0; person < people; person++)
        {
            var noise = new double[kinds.Length];
            var series = kinds.Select(_ => new List<Reading>()).ToArray();
            for (var night = 0; night < lead + 365; night++)
            {
                var shared = Normal();
                for (var i = 0; i < kinds.Length; i++)
                {
                    var fresh = Math.Sqrt(between) * shared + Math.Sqrt(1 - between) * Normal();
                    noise[i] = night == 0 ? fresh : nightToNight * noise[i] + Math.Sqrt(1 - nightToNight * nightToNight) * fresh;
                    series[i].Add(new Reading(Last.AddDays(night), Math.Round(kinds[i].Mean + kinds[i].Sd * noise[i], kinds[i].Decimals)));
                }
            }

            var on = false;
            for (var night = lead; night < lead + 365; night++)
            {
                var from = night - lead;
                var signals = kinds.Select((k, i) => (k.Signal, Readings: series[i].GetRange(from, lead + 1))).ToDictionary(x => x.Signal, x => x.Readings);
                var now = UnusualNights.Find(signals, Last.AddDays(night)).Count > 0;
                if (now && !on) alarms++;
                on = now;
            }
        }
        return (double)alarms / people;
    }
}

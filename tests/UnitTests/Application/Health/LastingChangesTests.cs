using Bloom.Application.Health;
using Xunit.Abstractions;

namespace UnitTests.Application.Health;

/// <summary>When a level counts as moved (#397), on series made for it and on simulated people.</summary>
public sealed class LastingChangesTests(ITestOutputHelper output)
{
    private static readonly DateOnly Start = new(2026, 1, 1);
    private const double Smallest = 2;

    /// <summary>A resting heart rate that varies by chance around `level`, like the simulated people below.</summary>
    private static List<Reading> Series(int days, Func<int, double?> level, int seed = 1)
    {
        var noise = Noise(new Random(seed), 0.3);
        return [.. Enumerable.Range(0, days).Select(d => (Day: d, Value: level(d) + 2.5 * noise())).Where(x => x.Value is not null)
            .Select(x => new Reading(Start.AddDays(x.Day), Math.Round(x.Value!.Value)))];
    }

    private static IReadOnlyList<LevelShift> Find(List<Reading> readings) => LastingChanges.Find(readings, Smallest, DateOnly.MinValue);

    [Fact]
    public void A_level_that_moved_and_stayed_is_found_on_the_day_it_started()
    {
        var found = Enumerable.Range(1, 40).Select(seed => Find(Series(120, d => d < 80 ? 58 : 51, seed))).ToList();

        Assert.All(found, f => Assert.InRange(Assert.Single(f).Since.DayNumber - Start.DayNumber, 74, 86));
        Assert.True(found.Count(f => Math.Abs(f[0].Since.DayNumber - Start.DayNumber - 80) <= 2) >= 36);
    }

    [Fact]
    public void Up_counts_as_much_as_down() => Assert.Single(Find(Series(120, d => d < 80 ? 51 : 58)));

    [Fact]
    public void Two_changes_far_apart_are_both_found() =>
        Assert.Equal(2, Find(Series(240, d => d < 80 ? 58 : d < 160 ? 50 : 58)).Count);

    [Theory]
    [InlineData(3, 0)] // A few unusual days.
    [InlineData(7, 0)] // One bad week.
    [InlineData(10, 0.02)] // A holiday: gone again the day after, if it shows at all.
    public void A_spell_is_nothing_during_or_after_it(int length, double most)
    {
        var looks = (from seed in Enumerable.Range(1, 20) from today in Enumerable.Range(80, 51) select (seed, today)).ToList();
        var marked = looks.Count(l => Find(Series(l.today, d => d >= 80 && d < 80 + length ? 66 : 55, l.seed)).Count > 0);
        Assert.True(marked <= most * looks.Count, $"{marked} of {looks.Count}");
    }

    [Fact]
    public void A_level_that_came_back_is_no_longer_marked()
    {
        Assert.Single(Find(Series(105, d => d < 80 ? 58 : 50)));
        Assert.Empty(Find(Series(160, d => d is >= 80 and < 105 ? 50 : 58)));
    }

    [Theory]
    [InlineData(13, 40)]
    [InlineData(40, 13)]
    public void Fourteen_readings_on_each_side_are_the_least(int before, int after)
    {
        Assert.Empty(Find(Series(before + after, d => d < before ? 60 : 48)));
        Assert.Single(Find(Series(before + after + 4, d => d < before + 2 ? 60 : 48)));
    }

    [Fact]
    public void Very_steady_numbers_do_not_make_one_beat_a_change()
    {
        Assert.Empty(LastingChanges.Find([.. Enumerable.Range(0, 120).Select(d => new Reading(Start.AddDays(d), d < 60 ? 50 : 51))], Smallest, DateOnly.MinValue));
        Assert.Single(LastingChanges.Find([.. Enumerable.Range(0, 120).Select(d => new Reading(Start.AddDays(d), d < 60 ? 50 : 53))], Smallest, DateOnly.MinValue));
    }

    [Fact]
    public void Nothing_and_a_single_reading_are_fine()
    {
        Assert.Empty(Find([]));
        Assert.Empty(Find(Series(1, _ => 50)));
    }

    /// <summary>The false alarms on /methods (LastingChangesSection.tsx): change that text when these limits change.</summary>
    [Theory]
    [InlineData("chance", 0.3, 0, 0, 0, 0)]
    [InlineData("days alike", 0.5, 0, 0, 0, 0)]
    [InlineData("days very alike", 0.7, 0, 0, 0, 0)]
    [InlineData("weekends", 0.3, 1.5, 0, 0, 0)]
    [InlineData("gaps", 0.5, 0, 0, 0.35, 0)]
    [InlineData("drift", 0.3, 0, 4, 0, 0)] // 10 beats a year.
    [InlineData("strong drift", 0.5, 0, 6, 0, 0)] // 15 beats a year.
    [InlineData("seasons", 0.5, 0, 0, 0, 1.5)] // 7.5 beats between summer and winter.
    public void People_without_a_lasting_change_see_less_than_one_a_year(string kind, double phi, double weekend, double drift, double gaps, double season)
    {
        var perYear = MarksPerYear(phi, weekend, drift, gaps, season);
        output.WriteLine($"{kind}: {perYear:0.000}");
        // "Less than once in ten years" by chance, "once in two years at most" with drift or seasons.
        Assert.True(perYear <= (drift + season > 0 ? 0.5 : phi > 0.5 ? 0.2 : 0.1), $"{kind}: {perYear:0.00} a year");
    }

    [Fact]
    public void The_methods_page_says_how_often_a_real_change_is_found()
    {
        double Found(double sds, int daysAfter) => Enumerable.Range(1, 400).Count(seed =>
        {
            var random = new Random(seed);
            var noise = Noise(random, 0.5);
            var series = Enumerable.Range(0, 120 + daysAfter).Select(d => new Reading(Start.AddDays(d), Math.Round(55 + 2.5 * (noise() + (d < 120 ? 0 : sds))))).ToList();
            return Find(series).Any(s => Math.Abs(s.Since.DayNumber - Start.DayNumber - 120) <= 7);
        }) / 400.0;
        var rates = new[] { Found(2, 21), Found(2, 42), Found(3, 21), Found(3, 42) };
        output.WriteLine(string.Join(" ", rates));
        // "About 4 in 10 after three weeks and 6 in 10 after six; one of three times that spread 9 in 10".
        Assert.Equal([0.4, 0.6], rates.Take(2).Select(r => Math.Round(r, 1)));
        Assert.All(rates.Skip(2), r => Assert.True(r >= 0.9));
    }

    /// <summary>Looked at every day for a year, by simulated people whose level never jumps: how many different days get marked.</summary>
    /// <param name="phi">Correlation of a day with the day before; the other sizes are in day-to-day SDs (2.5 beats).</param>
    private static double MarksPerYear(double phi, double weekend, double drift, double gaps, double season, int people = 200)
    {
        const int lead = 2 * LastingChanges.WindowDays, days = lead + 365;
        var marks = 0;
        Parallel.For(0, people, person =>
        {
            var random = new Random(397 + person);
            var noise = Noise(random, phi);
            var phase = random.NextDouble() * 2 * Math.PI;
            var series = new List<Reading>();
            var seen = new List<int>();
            for (var d = 0; d < days; d++)
            {
                var value = noise() + (d % 7 >= 5 ? weekend : 0) + drift * d / 365 + season * Math.Sin(2 * Math.PI * d / 365 + phase);
                if (random.NextDouble() < gaps) continue;
                series.Add(new Reading(Start.AddDays(d), Math.Round(55 + 2.5 * value)));
                if (d < lead) continue;
                // Only the last 60 days can still change; earlier ones were seen on earlier days.
                var recent = series.FindIndex(r => r.Date >= Start.AddDays(d - lead));
                foreach (var shift in LastingChanges.Find(series.GetRange(recent, series.Count - recent), Smallest, Start.AddDays(d - LastingChanges.WindowDays + 1)))
                {
                    var day = shift.Since.DayNumber;
                    if (seen.Any(s => Math.Abs(s - day) <= 14)) continue;
                    seen.Add(day);
                    Interlocked.Increment(ref marks);
                }
            }
        });
        return (double)marks / people;
    }

    private static Func<double> Noise(Random random, double phi)
    {
        double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
        var last = Normal();
        return () => last = phi * last + Math.Sqrt(1 - phi * phi) * Normal();
    }
}

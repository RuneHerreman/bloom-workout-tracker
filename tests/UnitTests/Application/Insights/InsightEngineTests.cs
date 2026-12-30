using Bloom.Application.Insights;
using Xunit.Abstractions;

namespace UnitTests.Application.Insights;

/// <summary>The insight engine (#90) on made-up data of which the truth is known.</summary>
[Trait("Category", "Simulation")]
public sealed class InsightEngineTests(ITestOutputHelper output)
{
    private static readonly DateOnly Start = new(2026, 1, 5);

    /// <summary>One made-up person: a few lifts, trained every 2 to 3 days, with ten things that might matter.</summary>
    /// <param name="Effect">The real effect of HRV above normal, in ln.</param>
    /// <param name="Progress">Strength gained per day, in ln.</param>
    /// <param name="Memory">How much of a day's form carries over to the next session.</param>
    private sealed record Person(int Days = 40, double Effect = 0, double Progress = 0, double Memory = 0, int Lifts = 2)
    {
        public EngineResult Run(int seed, double rate = InsightEngine.FalseDiscoveryRate) => InsightEngine.Find([Data(seed)], rate);

        /// <summary>What's shown at each weekly look of a year, with only the data from before it.</summary>
        public IEnumerable<EngineResult> Weekly(int seed, double rate)
        {
            var (outcome, predictors) = Data(seed);
            for (var week = 1; week <= 52; week++)
            {
                var monday = Start.AddDays(7 * week);
                Dictionary<DateOnly, double> Before(IReadOnlyDictionary<DateOnly, double> byDay) => byDay.Where(d => d.Key < monday).ToDictionary();
                yield return InsightEngine.Find([(
                    outcome with { Series = [.. outcome.Series.Select(s => new PerformanceSeries(Before(s.LnByDay)))] },
                    [.. predictors.Select(p => p with { ByDay = Before(p.ByDay) })])], rate);
            }
        }

        public (Outcome, List<Predictor>) Data(int seed)
        {
            var random = new Random(seed);
            double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());

            List<DateOnly> dates = [Start];
            // Days sessions, or as many as fit in a year.
            while (Days > 0 ? dates.Count < Days : dates[^1].DayNumber - Start.DayNumber < 362) dates.Add(dates[^1].AddDays(random.Next(2, 4)));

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
            return (new Outcome("Strength", lifts), predictors);
        }
    }

    private static readonly double FourPercent = Math.Log(1.04);

    [Fact]
    public void A_real_effect_is_found_with_an_interval_around_it()
    {
        // This one person doesn't get past the stricter rate; how often effects are found at it is the next test.
        var result = new Person(Effect: FourPercent, Lifts: 1).Run(1, 0.1);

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

        // 82% before the weekend was taken out, 79% after: the price of not being fooled by a heavy weekend.
        Assert.True(found.Count > runs.Count * 0.75, $"found {found.Count} of {runs.Count}");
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

    /// <summary>Whether this person is ever shown an insight (about HRV, when that's the real one) in a year of weekly looks.</summary>
    /// <param name="twice">Only what passed two weeks in a row is shown.</param>
    private static bool EverSees(Person person, int seed, double rate, bool twice)
    {
        EngineResult? last = null;
        foreach (var week in person.Weekly(seed, rate))
        {
            var shown = !twice ? week : last is null ? null : InsightEngine.Confirmed(week, last);
            last = week;
            if (shown?.Associations.Any(a => person.Effect == 0 || a.Predictor == "Hrv") == true) return true;
        }
        return false;
    }

    private static int Count(int people, Func<int, bool> sees) => Enumerable.Range(0, people).AsParallel().Count(sees);

    [Fact]
    public void Looking_every_week_for_a_year_fools_at_most_1_in_10_people()
    {
        var person = new Person(Days: 0);
        var before = Count(1000, seed => EverSees(person, seed, 0.1, twice: false));
        var after = Count(1000, seed => EverSees(person, seed, InsightEngine.FalseDiscoveryRate, twice: true));

        output.WriteLine($"Ever fooled in a year: {before / 10.0}% with one look at q = 0.1, {after / 10.0}% with two weeks in a row at q = 0.05");
        Assert.True(after <= 100, $"{after} of 1000");
        Assert.True(before > after, $"{before} before, {after} after");
    }

    /// <summary>Whether this person ever sees an insight (about HRV, when that's the real one) that passed this many weeks in a row.</summary>
    private static bool EverSeesInARow(Person person, int seed, int weeks)
    {
        List<EngineResult> recent = [];
        foreach (var week in person.Weekly(seed, InsightEngine.FalseDiscoveryRate))
        {
            recent.Insert(0, week);
            if (recent.Count > InsightEngine.SteadyWeeks) recent.RemoveAt(recent.Count - 1);
            if (InsightEngine.InARow(recent).Associations.Any(a => a.Weeks >= weeks && (person.Effect == 0 || a.Predictor == "Hrv"))) return true;
        }
        return false;
    }

    [Fact]
    public void A_steady_insight_fools_far_fewer_people_than_an_early_sign()
    {
        var person = new Person(Days: 0);
        var early = Count(1000, seed => EverSeesInARow(person, seed, InsightEngine.EarlyWeeks));
        var steady = Count(1000, seed => EverSeesInARow(person, seed, InsightEngine.SteadyWeeks));
        var real = Count(200, seed => EverSeesInARow(new Person(Days: 0, Effect: FourPercent), seed, InsightEngine.SteadyWeeks));

        output.WriteLine($"Ever fooled in a year: {early / 10.0}% by an early sign, {steady / 10.0}% by a steady one; real effect steady within a year: {real / 2.0}%");
        Assert.True(early <= 100, $"{early} of 1000");
        Assert.True(steady * 2 <= early, $"{steady} steady, {early} early");
        Assert.True(real >= 160, $"{real} of 200");
    }

    [Fact]
    public void Weeks_in_a_row_count_back_until_one_did_not_pass()
    {
        static Association Found(string predictor, double effect) => new("Strength", predictor, effect, 0, 0, 40, null, Start, Start, 0.01, []);
        static EngineResult Week(params Association[] found) => new(found, 10, 40);
        var weeks = new[]
        {
            Week(Found("Long", 0.03), Found("Short", 0.03), Found("New", 0.03)),
            Week(Found("Long", 0.02), Found("Short", 0.03)),
            Week(Found("Long", 0.02), Found("Short", -0.03)),
            Week(Found("Long", 0.02)),
        };

        Assert.Equal([("Long", 4), ("Short", 2)], InsightEngine.InARow(weeks).Associations.Select(a => (a.Predictor, a.Weeks)));
        Assert.True(InsightEngine.StillInARow(weeks));
        Assert.False(InsightEngine.StillInARow(weeks[..3].Append(Week()).ToArray()));
        Assert.True(InsightEngine.StillInARow(weeks[..1]));
    }

    [Fact]
    public void Asking_twice_does_not_lose_the_real_effects()
    {
        var once = Count(200, seed => new Person(Effect: FourPercent).Run(seed, 0.1).Associations.Any(a => a.Predictor == "Hrv"));
        var inAYear = Count(200, seed => EverSees(new Person(Days: 0, Effect: FourPercent), seed, InsightEngine.FalseDiscoveryRate, twice: true));

        output.WriteLine($"Real effect seen: {once / 2.0}% with one look before, {inAYear / 2.0}% within a year now");
        Assert.True(inAYear >= once - 20, $"{inAYear} of 200, against {once}");
    }

    [Fact]
    public void An_insight_has_to_pass_two_weeks_in_the_same_direction()
    {
        static Association Found(string predictor, double effect) => new("Strength", predictor, effect, 0, 0, 40, null, Start, Start, 0.01, []);
        static EngineResult Week(params Association[] found) => new(found, 10, 40);

        var shown = InsightEngine.Confirmed(
            Week(Found("Twice", 0.03), Found("New", 0.03), Found("Turned", 0.03)),
            Week(Found("Twice", 0.02), Found("Gone", 0.03), Found("Turned", -0.03)));

        Assert.Equal(Found("Twice", 0.03).Effect, Assert.Single(shown.Associations).Effect);
        Assert.Equal("Twice", shown.Associations[0].Predictor);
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

    // ── How big a link the data could have found (#249) ──

    private static double Hrv(EngineResult r) => Math.Abs(r.Detectable!.Single(d => d.Predictor == "Hrv").Effect);

    [Fact]
    public void The_detectable_effect_is_what_the_noise_and_the_number_of_days_allow()
    {
        // Independent days, a tested pair of one: the standard error of a difference of two equal groups is 2 σ / √n.
        const double sigma = 0.02;
        const int days = 1000;
        var dates = Enumerable.Range(0, days).Select(i => Start.AddDays(i)).ToList();
        var detectable = Enumerable.Range(0, 20).Select(seed =>
        {
            var random = new Random(seed);
            double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
            return InsightEngine.Find([(
                new Outcome("Strength", [new PerformanceSeries(dates.ToDictionary(d => d, _ => sigma * Normal()))]),
                [new Predictor("Hrv", PredictorKind.Grouped, dates.ToDictionary(d => d, d => (double)(random.Next(2))))])]);
        }).Select(Hrv).Average();

        var analytic = (InsightEngine.NormalQuantile(1 - InsightEngine.FalseDiscoveryRate / 2) + InsightEngine.NormalQuantile(InsightEngine.Power)) * 2 * sigma / Math.Sqrt(days);
        Assert.InRange(detectable, analytic * 0.9, analytic * 1.1);
    }

    [Fact]
    public void People_with_an_effect_exactly_that_size_mostly_get_the_insight()
    {
        // The typical person's: the mean is pulled up by the few with hardly any usable days. Some have none at all (no size
        // could be found), and are left out.
        var sizes = Enumerable.Range(0, 100).Select(seed => new Person().Run(seed)).Where(r => r.Detectable!.Any(d => d.Predictor == "Hrv"))
            .Select(Hrv).Order().ToList();
        var size = sizes[sizes.Count / 2];
        var found = Count(400, seed => new Person(Effect: size).Run(1000 + seed).Associations.Any(a => a.Predictor == "Hrv"));
        output.WriteLine($"detectable {size:P2}, found {found} of 400");
        Assert.InRange(found, 400 * 0.7, 400 * 0.9);
    }

    [Fact]
    public void A_pair_with_an_insight_has_no_detectable_effect()
    {
        var result = new Person(Effect: FourPercent, Lifts: 1).Run(1, 0.1);

        Assert.Contains(result.Associations, a => a.Predictor == "Hrv");
        Assert.DoesNotContain(result.Detectable!, d => d.Predictor == "Hrv");
        // Every pair is either an insight or has a detectable size, unless its data is so thin that no size could be found.
        Assert.InRange(result.Associations.Count + result.Detectable!.Count, 1, result.Tested);
    }

    [Fact]
    public void Quantiles_of_the_normal_distribution_are_the_known_ones()
    {
        Assert.Equal(1.959964, InsightEngine.NormalQuantile(0.975), 5);
        Assert.Equal(0.841621, InsightEngine.NormalQuantile(0.8), 5);
        Assert.Equal(-2.575829, InsightEngine.NormalQuantile(0.005), 5);
        Assert.Equal(3.719016, InsightEngine.NormalQuantile(1 - 1e-4), 5);
    }

    // ── Training load as the common cause (#250) ──

    /// <summary>
    /// Hard weeks shorten sleep and weaken lifts; sleep has an effect of its own of <paramref name="sleepEffect"/> (ln per hour).
    /// Returns the one sleep pair tested with and without taking the load out.
    /// </summary>
    private static (EngineResult Adjusted, EngineResult Unadjusted) LoadDrivesBoth(int seed, double sleepEffect)
    {
        var random = new Random(seed);
        double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
        List<DateOnly> dates = [Start];
        while (dates.Count < 60) dates.Add(dates[^1].AddDays(random.Next(2, 4)));
        double load = 0;
        var loads = dates.ToDictionary(d => d, _ => load = 0.8 * load + Normal() * 0.6);
        var sleep = dates.ToDictionary(d => d, d => 7 - 0.7 * loads[d] + Normal() * 0.6);
        var lift = new PerformanceSeries(dates.ToDictionary(d => d, d => 4.6 - 0.02 * loads[d] + sleepEffect * sleep[d] + Normal() * 0.015));
        (Outcome, List<Predictor>)[] questions = [(new Outcome("Strength", [lift]), [new Predictor("SleepLastNight", PredictorKind.Slope, sleep)])];
        return (InsightEngine.Find(questions, adjustment: new Predictor("TrainingFatigue", PredictorKind.Slope, loads)), InsightEngine.Find(questions));
    }

    private static bool SeesSleep(EngineResult r) => r.Associations.Any(a => a.Predictor == "SleepLastNight");

    [Fact]
    public void Sleep_that_only_goes_along_with_hard_weeks_is_not_an_insight_once_the_load_is_taken_out()
    {
        var people = Enumerable.Range(0, 400).AsParallel().Select(seed => LoadDrivesBoth(seed, 0)).ToList();
        var adjusted = people.Count(p => SeesSleep(p.Adjusted)) / 400.0;
        var unadjusted = people.Count(p => SeesSleep(p.Unadjusted)) / 400.0;
        output.WriteLine($"fooled: {unadjusted:P1} without the load, {adjusted:P1} with it");

        Assert.True(unadjusted > 0.1, $"{unadjusted:P1} fooled without adjusting: the simulation shows no problem");
        Assert.True(adjusted <= 0.1, $"{adjusted:P1} fooled");
    }

    [Fact]
    public void Sleep_with_an_effect_of_its_own_is_still_found_and_covered_once_the_load_is_taken_out()
    {
        const double effect = 0.02;
        var found = Enumerable.Range(0, 400).AsParallel().Select(seed => LoadDrivesBoth(seed, effect).Adjusted)
            .SelectMany(r => r.Associations.Where(a => a.Predictor == "SleepLastNight")).ToList();

        Assert.True(found.Count > 200, $"found {found.Count} of 400");
        var covered = found.Count(a => a.Low <= effect && effect <= a.High) / (double)found.Count;
        Assert.True(covered >= 0.9, $"{covered:P0} of the intervals contain the effect");
    }

    [Fact]
    public void Too_few_days_with_a_load_test_everything_as_it_is()
    {
        var person = new Person(Effect: FourPercent);
        var (outcome, predictors) = person.Data(1);
        var fewDays = outcome.Series[0].LnByDay.Keys.Take(InsightEngine.MinDays - 1).ToDictionary(d => d, _ => 1.0);

        Assert.Equivalent(InsightEngine.Find([(outcome, predictors)]).Associations,
            InsightEngine.Find([(outcome, predictors)], adjustment: new Predictor("TrainingFatigue", PredictorKind.Slope, fewDays)).Associations, strict: true);
    }

    [Fact]
    public void A_load_known_only_for_the_last_months_does_not_throw_the_rest_of_the_year_away()
    {
        var person = new Person(Days: 0, Effect: FourPercent);
        var (found, withRecentLoad) = (0, 0);
        foreach (var seed in Enumerable.Range(0, 100))
        {
            var (outcome, predictors) = person.Data(seed);
            var last = outcome.Series[0].LnByDay.Keys.Max();
            var load = new Predictor("TrainingFatigue", PredictorKind.Slope, outcome.Series[0].LnByDay.Keys.Where(d => d > last.AddDays(-90)).ToDictionary(d => d, d => (double)(d.DayNumber % 5)));
            bool SeesHrv(EngineResult r) => r.Associations.Any(a => a.Predictor == "Hrv");
            if (SeesHrv(InsightEngine.Find([(outcome, predictors)]))) found++;
            if (SeesHrv(InsightEngine.Find([(outcome, predictors)], adjustment: load))) withRecentLoad++;
        }
        output.WriteLine($"found {found} of 100, {withRecentLoad} with load for the last 90 days");

        Assert.True(found > 80, $"found {found} of 100");
        Assert.Equal(found, withRecentLoad);
    }

    [Fact]
    public void A_load_known_on_nearly_every_day_is_still_taken_out()
    {
        // As LoadDrivesBoth, with the load missing on one day in twenty.
        var fooled = Enumerable.Range(0, 400).AsParallel().Count(seed =>
        {
            var random = new Random(seed);
            double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
            List<DateOnly> dates = [Start];
            while (dates.Count < 60) dates.Add(dates[^1].AddDays(random.Next(2, 4)));
            double load = 0;
            var loads = dates.ToDictionary(d => d, _ => load = 0.8 * load + Normal() * 0.6);
            var sleep = dates.ToDictionary(d => d, d => 7 - 0.7 * loads[d] + Normal() * 0.6);
            var lift = new PerformanceSeries(dates.ToDictionary(d => d, d => 4.6 - 0.02 * loads[d] + Normal() * 0.015));
            var known = loads.Where((_, i) => i % 20 != 7).ToDictionary();
            return SeesSleep(InsightEngine.Find([(new Outcome("Strength", [lift]), [new Predictor("SleepLastNight", PredictorKind.Slope, sleep)])],
                adjustment: new Predictor("TrainingFatigue", PredictorKind.Slope, known)));
        });

        Assert.True(fooled <= 40, $"{fooled} of 400 fooled");
    }

    [Fact]
    public void Of_predictors_in_one_topic_only_the_one_with_the_lowest_p_value_is_shown()
    {
        static Association Found(string outcome, string predictor, double p) => new(outcome, predictor, 0.03, 0.01, 0.05, 40, null, Start, Start, p, []);

        var shown = GetAssociations.OnePerTopic([
            Found("Strength", "SleepLastNight", 0.004), Found("Strength", "SleepThreeNights", 0.001), Found("Strength", "CheckInMood", 0.002),
            Found("RunningPace", "SleepLastNight", 0.003), Found("Strength", "LaterThanUsual", 0.01), Found("Strength", "CheckInStress", 0.02)]).ToList();

        Assert.Equal(
            [("Strength", "SleepThreeNights"), ("Strength", "CheckInMood"), ("RunningPace", "SleepLastNight"), ("Strength", "LaterThanUsual")],
            shown.Select(a => (a.Outcome, a.Predictor)));
    }

    // ── The day of the week ──

    /// <summary>
    /// A fixed week, three lifts on Tuesday, Thursday and Saturday, and Saturday's heavier (3% higher, as with a heavy day
    /// at the weekend). Sleep is an hour longer before the weekend. Sleep has <paramref name="sleepEffect"/> of its own (ln per hour).
    /// </summary>
    private static (Outcome, List<Predictor>) FixedWeek(int seed, double sleepEffect)
    {
        var random = new Random(seed);
        double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
        var dates = Enumerable.Range(0, 364).Select(i => Start.AddDays(i))
            .Where(d => d.DayOfWeek is DayOfWeek.Tuesday or DayOfWeek.Thursday or DayOfWeek.Saturday && random.NextDouble() < 0.9).ToList();
        var sleep = dates.ToDictionary(d => d, d => 7 + (d.DayOfWeek == DayOfWeek.Saturday ? 1 : 0) + Normal() * 0.8);
        double form = 0;
        var shared = dates.ToDictionary(d => d, _ => form = 0.4 * form + Normal() * 0.012);
        var lifts = Enumerable.Range(0, 3).Select(l => new PerformanceSeries(dates.ToDictionary(d => d,
            d => 4.6 + l + (d.DayOfWeek == DayOfWeek.Saturday ? 0.03 : 0) + sleepEffect * sleep[d] + shared[d] + Normal() * 0.015))).ToList();
        List<Predictor> predictors =
        [
            new("SleepLastNight", PredictorKind.Slope, sleep),
            .. Enumerable.Range(0, 4).Select(i => new Predictor($"Item{i}", PredictorKind.Slope, dates.ToDictionary(d => d, _ => (double)random.Next(1, 6)))),
        ];
        return (new Outcome("Strength", lifts), predictors);
    }

    [Fact]
    public void A_heavy_weekend_with_more_sleep_before_it_is_not_a_sleep_insight()
    {
        var people = Enumerable.Range(0, 200).AsParallel().Select(seed => FixedWeek(seed, 0)).ToList();
        var before = people.Count(q => SeesSleep(InsightEngine.Find([q], weekdays: false))) / 200.0;
        var after = people.Count(q => SeesSleep(InsightEngine.Find([q]))) / 200.0;
        output.WriteLine($"fooled about sleep: {before:P1} with the weekday left in, {after:P1} with it taken out");

        Assert.True(before > 0.25, $"{before:P1} fooled with the weekday left in: the simulation shows no problem");
        Assert.True(after <= 0.1, $"{after:P1} fooled");
    }

    [Fact]
    public void Sleep_with_an_effect_of_its_own_is_still_found_in_a_fixed_week()
    {
        const double effect = 0.015;
        var found = Enumerable.Range(0, 200).AsParallel().Select(seed => InsightEngine.Find([FixedWeek(seed, effect)]))
            .SelectMany(r => r.Associations.Where(a => a.Predictor == "SleepLastNight")).ToList();
        output.WriteLine($"found {found.Count} of 200");

        Assert.True(found.Count > 140, $"found {found.Count} of 200");
        var covered = found.Count(a => a.Low <= effect && effect <= a.High) / (double)found.Count;
        Assert.True(covered >= 0.85, $"{covered:P0} of the intervals contain the effect");
    }

    // ── A size that only just passed (#314) ──

    [Theory]
    [InlineData(0.005, true)]
    [InlineData(0.015, false)]
    public void A_small_real_link_that_is_shown_is_usually_said_to_be_too_big_and_a_clear_one_rarely(double effect, bool usually)
    {
        var shown = Enumerable.Range(0, 400).AsParallel().Select(seed => InsightEngine.Find([FixedWeek(seed, effect)]))
            .SelectMany(r => r.Associations.Where(a => a.Predictor == "SleepLastNight")).ToList();
        var flagged = shown.Count(a => a.Exaggeration is not null) / (double)shown.Count;
        output.WriteLine($"{effect:P1}/h: shown {shown.Count} of 400, {shown.Average(a => a.Effect) / effect:F2}× too big on average, flagged {flagged:P0}");

        Assert.True(shown.Count >= 20, $"shown {shown.Count} of 400");
        if (usually) Assert.True(flagged > 0.6, $"{flagged:P0} flagged");
        else Assert.True(flagged < 0.15, $"{flagged:P0} flagged");
    }

    [Theory]
    [InlineData(2.6, 2.576, 3.0)]
    [InlineData(3.2, 2.576, 1.6)]
    [InlineData(3.3, 2.576, 1.4)]
    [InlineData(3.6, 2.576, null)]
    [InlineData(5.0, 2.576, null)]
    public void How_much_too_big_follows_how_far_past_the_threshold_it_is(double z, double threshold, double? expected) =>
        Assert.Equal(expected, InsightEngine.Exaggeration(z, threshold));

    /// <summary>
    /// A year of runs, every third day or so, by someone whose heart rate rises in a straight line with speed:
    /// HR = rest + <paramref name="offset"/> + b × speed, with b (bpm per m/min) their running economy (#313).
    /// Per hour more sleep the night before they run <paramref name="faster"/> faster (in ln) and their economy is
    /// <paramref name="fitter"/> better. Gives the engine's question with the measure Bloom uses, and the old metres per heartbeat.
    /// </summary>
    private static ((Outcome, List<Predictor>) Economy, (Outcome, List<Predictor>) PerBeat) Runner(int seed, double faster, double fitter, double offset = 0)
    {
        var random = new Random(seed);
        double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
        var (rest, max) = (48 + random.Next(16), 182 + random.Next(16));
        Dictionary<DateOnly, double> sleep = [], economy = [], perBeat = [];
        for (var i = 0; i < 364; i++)
        {
            if (i % 3 != 0 && random.NextDouble() >= 0.1) continue;
            var (date, hours) = (Start.AddDays(i), 7 + Normal() * 0.9);
            var speed = 180 * Math.Exp(0.05 * Normal() + faster * (hours - 7));
            var hr = rest + offset + 0.5 * speed * Math.Exp(-fitter * (hours - 7) + 0.02 * Normal());
            var (seconds, metres) = (2400.0, speed * 40);
            sleep[date] = hours;
            economy[date] = GetAssociations.RunningEconomy(metres, seconds, hr, rest, max)!.Value;
            perBeat[date] = Math.Log(metres / (hr * seconds / 60));
        }
        List<Predictor> predictors =
        [
            new("SleepLastNight", PredictorKind.Slope, sleep),
            .. Enumerable.Range(0, 15).Select(k => new Predictor($"Item{k}", PredictorKind.Slope, sleep.Keys.ToDictionary(d => d, _ => Normal()))),
        ];
        return ((new Outcome("RunningPace", [new(economy)]), predictors), (new Outcome("RunningPace", [new(perBeat)]), predictors));
    }

    private static double Share(IEnumerable<EngineResult> people) =>
        people.Select(r => SeesSleep(r) ? 1d : 0).Average();

    [Theory]
    [InlineData(0.03, 0)]
    [InlineData(-0.03, 0)]
    // The line meets zero speed a little above the resting heart rate (standing rather than lying down).
    [InlineData(0.03, 10)]
    public void Running_only_faster_or_slower_is_not_a_running_insight(double faster, double offset)
    {
        var people = Enumerable.Range(0, 400).AsParallel().Select(seed => Runner(seed, faster, 0, offset)).ToList();
        var perBeat = Share(people.Select(p => InsightEngine.Find([p.PerBeat])));
        var economy = Share(people.Select(p => InsightEngine.Find([p.Economy])));
        output.WriteLine($"fooled: {perBeat:P1} with metres per heartbeat, {economy:P1} with speed for the heart rate reserve");

        Assert.True(perBeat > 0.5, $"{perBeat:P1} fooled by metres per heartbeat: the simulation shows no problem");
        Assert.True(economy < 0.1, $"{economy:P1} fooled");
    }

    [Theory]
    [InlineData(0)]
    [InlineData(0.03)] // Fitter and also running faster.
    public void A_real_change_in_running_economy_is_still_found_and_covered(double faster)
    {
        const double fitter = 0.02;
        var found = Enumerable.Range(0, 400).AsParallel().Select(seed => InsightEngine.Find([Runner(seed, faster, fitter).Economy]))
            .SelectMany(r => r.Associations.Where(a => a.Predictor == "SleepLastNight")).ToList();
        var covered = found.Count(a => a.Low <= fitter && fitter <= a.High) / (double)found.Count;
        output.WriteLine($"found {found.Count} of 400, {covered:P0} of the intervals contain the effect");

        Assert.True(found.Count > 300, $"found {found.Count} of 400");
        Assert.True(covered >= 0.85, $"{covered:P0} of the intervals contain the effect");
    }

    // ── Heavy and light days (#315) ──

    /// <summary>
    /// A year of two lifts every 2 to 3 days, alternating heavy (3-5 reps) and light (8-10 reps) sessions, or, with
    /// <paramref name="heavyAfterSleep"/>, heavy when they slept well. The 1RM formula reads a light day <paramref name="gap"/>
    /// (ln) lower than a heavy one of the same strength (estimates from different rep ranges disagree; Nuzzo et al. 2024).
    /// Sleep has <paramref name="sleepEffect"/> of its own (ln per hour). Gives the question as one series per lift (today)
    /// and as one per lift and rep band.
    /// </summary>
    private static ((Outcome, List<Predictor>) PerLift, (Outcome, List<Predictor>) PerBand) HeavyAndLight(int seed, double sleepEffect, double gap, bool heavyAfterSleep, int sessions = 0)
    {
        var random = new Random(seed);
        double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
        List<DateOnly> dates = [Start];
        while (sessions > 0 ? dates.Count < sessions : dates[^1].DayNumber - Start.DayNumber < 362) dates.Add(dates[^1].AddDays(random.Next(2, 4)));
        var sleep = dates.ToDictionary(d => d, _ => 7 + Normal() * 0.8);
        var heavy = dates.Select((d, i) => (d, i)).ToDictionary(x => x.d, x => heavyAfterSleep ? sleep[x.d] + Normal() * 0.4 > 7 : x.i % 2 == 0);
        double form = 0;
        var shared = dates.ToDictionary(d => d, _ => form = 0.4 * form + Normal() * 0.012);
        var lifts = Enumerable.Range(0, 2).Select(l => dates.ToDictionary(d => d,
            d => 4.6 + l + sleepEffect * sleep[d] + (heavy[d] ? 0 : -gap) + shared[d] + Normal() * 0.015)).ToList();
        List<Predictor> predictors =
        [
            new("SleepLastNight", PredictorKind.Slope, sleep),
            .. Enumerable.Range(0, 4).Select(i => new Predictor($"Item{i}", PredictorKind.Slope, dates.ToDictionary(d => d, _ => (double)random.Next(1, 6)))),
        ];
        var perBand = lifts.SelectMany(l => new[] { true, false }.Select(band => new PerformanceSeries(l.Where(d => heavy[d.Key] == band).ToDictionary()))).ToList();
        return ((new Outcome("Strength", [.. lifts.Select(l => new PerformanceSeries(l))]), predictors), (new Outcome("Strength", perBand), predictors));
    }

    /// <summary>Of 400 such people: how many get a sleep insight, and how many of those intervals contain the real effect.</summary>
    private static (double Found, double Covered) SleepFound(double sleepEffect, double gap, bool heavyAfterSleep, int sessions, bool perBand)
    {
        var found = Enumerable.Range(0, 400).AsParallel().Select(seed => HeavyAndLight(seed, sleepEffect, gap, heavyAfterSleep, sessions))
            .Select(p => InsightEngine.Find([perBand ? p.PerBand : p.PerLift]))
            .SelectMany(r => r.Associations.Where(a => a.Predictor == "SleepLastNight")).ToList();
        return (found.Count / 400.0, found.Count == 0 ? 0 : found.Count(a => a.Low <= sleepEffect && sleepEffect <= a.High) / (double)found.Count);
    }

    [Theory]
    [InlineData(0.02, 0)]
    [InlineData(0.04, 0)]
    [InlineData(0.04, 60)]
    public void Heavy_days_after_a_good_night_fool_one_series_per_lift_but_not_one_per_rep_band(double gap, int sessions)
    {
        var perLift = SleepFound(0, gap, heavyAfterSleep: true, sessions, perBand: false).Found;
        var perBand = SleepFound(0, gap, heavyAfterSleep: true, sessions, perBand: true).Found;
        output.WriteLine($"fooled about sleep, formula {gap:P0} apart: {perLift:P1} per lift, {perBand:P1} per band");

        Assert.True(perLift > 0.9, $"{perLift:P1} fooled per lift: the simulation shows no problem");
        Assert.True(perBand <= 0.05, $"{perBand:P1} fooled per band");
    }

    [Theory]
    [InlineData(0.01, 0.02, 0)]
    [InlineData(0.01, 0.04, 0)]
    [InlineData(0.015, 0.04, 60)]
    public void Alternating_heavy_and_light_days_a_real_link_is_found_more_often_per_rep_band(double effect, double gap, int sessions)
    {
        var perLift = SleepFound(effect, gap, heavyAfterSleep: false, sessions, perBand: false);
        var perBand = SleepFound(effect, gap, heavyAfterSleep: false, sessions, perBand: true);
        var fooled = (Lift: SleepFound(0, gap, false, sessions, false).Found, Band: SleepFound(0, gap, false, sessions, true).Found);
        output.WriteLine($"found {perLift.Found:P1} per lift, {perBand.Found:P1} per band ({perBand.Covered:P0} covered); fooled {fooled.Lift:P1} and {fooled.Band:P1}");

        Assert.True(perBand.Found > perLift.Found, $"{perBand.Found:P1} per band, {perLift.Found:P1} per lift");
        Assert.True(perBand.Covered >= 0.85, $"{perBand.Covered:P0} covered");
        Assert.True(fooled.Band <= 0.05, $"{fooled.Band:P1} fooled per band");
    }

    [Theory]
    [InlineData(0.01, 0, false, 0)]
    [InlineData(0.01, 0.04, true, 0)]
    [InlineData(0.01, 0, true, 0)]
    [InlineData(0.015, 0, true, 60)]
    public void What_splitting_costs_and_what_one_series_gets_wrong(double effect, double gap, bool heavyAfterSleep, int sessions)
    {
        var perLift = SleepFound(effect, gap, heavyAfterSleep, sessions, perBand: false);
        var perBand = SleepFound(effect, gap, heavyAfterSleep, sessions, perBand: true);
        output.WriteLine($"found {perLift.Found:P1} per lift ({perLift.Covered:P0} covered), {perBand.Found:P1} per band ({perBand.Covered:P0} covered)");

        // Per band always has intervals around the real effect. With heavy days after a good night it finds less (less sleep
        // left to compare within a band); one series per lift then mostly finds the formula's gap on top of it.
        Assert.True(perBand.Covered >= 0.85, $"{perBand.Covered:P0} covered");
        Assert.True(perBand.Found >= 0.5, $"{perBand.Found:P1} found per band");
        if (gap > 0) Assert.True(perLift.Covered < 0.1, $"{perLift.Covered:P0} covered per lift");
    }

    // ── The nights (#322) ──

    private static readonly double EightPercentPer20G = Math.Log(0.92) / 2;

    /// <summary>
    /// One made-up person's year of nights: ln RMSSD that drifts and carries over from night to night, with five things from the
    /// day before: alcohol (more at the weekend), caffeine in the afternoon, hours since the last meal, a late session, steps and
    /// movement outside training, which goes up and down with the steps.
    /// </summary>
    /// <param name="AlcoholEffect">ln RMSSD per 10 g of alcohol.</param>
    /// <param name="LoadDrives">Hard weeks bring late sessions, more alcohol and a lower HRV, with no effect of those on it.</param>
    private sealed record Sleeper(double AlcoholEffect = 0, bool LoadDrives = false)
    {
        public (Outcome Hrv, List<Predictor> Predictors, Predictor Load) Data(int seed)
        {
            var random = new Random(seed);
            double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
            var dates = Enumerable.Range(0, 364).Select(i => Start.AddDays(i)).ToList();
            double hardness = 0, noise = 0;
            var load = dates.ToDictionary(d => d, _ => hardness = 0.9 * hardness + Normal() * 0.4);
            var alcohol = dates.ToDictionary(d => d, d =>
                random.NextDouble() < (d.DayOfWeek is DayOfWeek.Friday or DayOfWeek.Saturday ? 0.6 : 0.2) + (LoadDrives ? 0.15 * load[d] : 0) ? 10.0 + random.Next(0, 6) * 10 : 0);
            var late = dates.ToDictionary(d => d, d => random.NextDouble() < 0.3 + (LoadDrives ? 0.25 * load[d] : 0) ? 1d : 0);
            var hrv = dates.ToDictionary(d => d, d =>
                4.1 + 0.1 * Math.Sin(d.DayNumber / 40.0) + AlcoholEffect * alcohol[d] / 10 - (LoadDrives ? 0.05 * load[d] : 0) + (noise = 0.5 * noise + Normal() * 0.07));
            var walked = dates.ToDictionary(d => d, _ => Normal());
            List<Predictor> predictors =
            [
                new(NightInsights_Alcohol, PredictorKind.Slope, alcohol, 10),
                new("CaffeineAfternoon", PredictorKind.Slope, dates.ToDictionary(d => d, _ => Math.Max(0, 60 + Normal() * 60)), 100),
                new("HoursSinceLastMeal", PredictorKind.Slope, dates.ToDictionary(d => d, _ => Math.Clamp(3 + Normal(), 0.5, 8)), 1),
                new("SessionBeforeBed", PredictorKind.Grouped, late),
                new("StepsDayBefore", PredictorKind.Slope, dates.ToDictionary(d => d, d => 8000 + walked[d] * 2500), 2000),
                new("MovementDayBefore", PredictorKind.Slope, dates.ToDictionary(d => d, d => Math.Max(0, 40 + (0.7 * walked[d] + 0.7 * Normal()) * 20)), 30),
            ];
            return (new Outcome("NightHrv", [new PerformanceSeries(hrv)], false), predictors, new Predictor("TrainingFatigue", PredictorKind.Slope, load));
        }

        public EngineResult Run(int seed, bool adjust = true, double rate = InsightEngine.NightFalseDiscoveryRate)
        {
            var (outcome, predictors, load) = Data(seed);
            return InsightEngine.Find([(outcome, predictors)], rate, adjust ? load : null);
        }

        /// <summary>What's shown at each weekly look of a year, with only the data from before it.</summary>
        public IEnumerable<EngineResult> Weekly(int seed, double rate = InsightEngine.NightFalseDiscoveryRate)
        {
            var (outcome, predictors, load) = Data(seed);
            for (var week = 5; week <= 52; week++)
            {
                var monday = Start.AddDays(7 * week);
                Dictionary<DateOnly, double> Before(IReadOnlyDictionary<DateOnly, double> byDay) => byDay.Where(d => d.Key < monday).ToDictionary();
                yield return InsightEngine.Find([(
                    outcome with { Series = [new PerformanceSeries(Before(outcome.Series[0].LnByDay))] },
                    [.. predictors.Select(p => p with { ByDay = Before(p.ByDay) })])], rate, load with { ByDay = Before(load.ByDay) });
            }
        }
    }

    private const string NightInsights_Alcohol = "AlcoholDayBefore";

    [Fact]
    public void Without_a_link_to_the_nights_fewer_than_1_in_10_people_get_an_insight_in_a_year_of_weekly_looks()
    {
        // Two weeks in a row, as what is shown (an early sign).
        var fooled = Enumerable.Range(0, 300).AsParallel().Count(seed =>
        {
            EngineResult? last = null;
            foreach (var week in new Sleeper().Weekly(seed))
            {
                if (last is not null && InsightEngine.Confirmed(week, last).Associations.Count > 0) return true;
                last = week;
            }
            return false;
        });
        output.WriteLine($"fooled about the nights: {fooled} of 300");
        Assert.True(fooled < 30, $"{fooled} of 300");
    }

    [Fact]
    public void A_year_of_nights_without_a_link_fools_fewer_than_1_in_10_at_one_look()
    {
        var fooled = Enumerable.Range(0, 400).AsParallel().Count(seed => new Sleeper().Run(seed).Associations.Count > 0);
        output.WriteLine($"fooled at one look: {fooled} of 400");
        Assert.True(fooled < 40, $"{fooled} of 400");
    }

    [Fact]
    public void Eight_percent_lower_HRV_for_20_g_of_alcohol_is_found_and_covered()
    {
        var found = Enumerable.Range(0, 300).AsParallel().Select(seed => new Sleeper(EightPercentPer20G).Run(seed))
            .SelectMany(r => r.Associations.Where(a => a.Predictor == NightInsights_Alcohol)).ToList();

        Assert.True(found.Count > 270, $"found {found.Count} of 300");
        var covered = found.Count(a => a.Low <= EightPercentPer20G && EightPercentPer20G <= a.High) / (double)found.Count;
        output.WriteLine($"found {found.Count} of 300, {covered:P0} covered");
        Assert.True(covered >= 0.85, $"{covered:P0} of the intervals contain the effect");
        Assert.All(found, a => Assert.True(a.Effect < 0));
    }

    [Fact]
    public void Hard_weeks_that_bring_late_sessions_and_a_lower_HRV_are_a_link_only_with_the_load_left_in()
    {
        bool SeesLate(EngineResult r) => r.Associations.Any(a => a.Predictor is "SessionBeforeBed" or NightInsights_Alcohol);
        var people = Enumerable.Range(0, 300).AsParallel().Select(seed => (Adjusted: new Sleeper(LoadDrives: true).Run(seed), Plain: new Sleeper(LoadDrives: true).Run(seed, adjust: false))).ToList();
        var (adjusted, plain) = (people.Count(p => SeesLate(p.Adjusted)) / 300.0, people.Count(p => SeesLate(p.Plain)) / 300.0);
        output.WriteLine($"fooled: {plain:P1} without the load, {adjusted:P1} with it");

        Assert.True(plain > 0.1, $"{plain:P1} fooled without adjusting: the simulation shows no problem");
        Assert.True(adjusted <= 0.1, $"{adjusted:P1} fooled");
    }

    [Fact]
    public void The_nights_do_not_count_as_training_days()
    {
        var (outcome, predictors, _) = new Sleeper().Data(1);
        Assert.Equal(0, InsightEngine.Find([(outcome, predictors)]).MostDays);
        Assert.True(InsightEngine.Find([(outcome with { CountsDays = true }, predictors)]).MostDays > 300);
    }

    [Fact]
    public void The_same_data_gives_the_same_insights() =>
        Assert.Equivalent(new Person(Effect: FourPercent).Run(5).Associations, new Person(Effect: FourPercent).Run(5).Associations, strict: true);
}

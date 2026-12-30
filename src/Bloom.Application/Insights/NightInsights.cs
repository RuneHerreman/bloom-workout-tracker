using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Domain.Health;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Application.Insights;

/// <summary>
/// What goes together with the night (#322): ln RMSSD, ln resting heart rate and ln minutes asleep, one per night (dated by the
/// morning it ends), against what the day before held. Only these predictors, chosen in advance: alcohol, caffeine after
/// 14:00, hours between the last food entry and falling asleep, a session ending within 3 hours of bed, steps, and movement outside training.
/// Same engine and gates as the performance outcomes; the unit is the night, not the training day.
/// </summary>
internal static class NightInsights
{
    public const string Hrv = "NightHrv";
    public const string RestingHr = "NightRestingHr";
    public const string Sleep = "NightSleep";

    public const string Alcohol = "AlcoholDayBefore";
    public const string Caffeine = "CaffeineAfternoon";
    public const string LastMeal = "HoursSinceLastMeal";
    public const string LateSession = "SessionBeforeBed";
    public const string Steps = "StepsDayBefore";

    public const string HrvMethod = "insights-night-hrv";
    public const string RestingHrMethod = "insights-night-resting-hr";
    public const string SleepMethod = "insights-night-sleep";

    public static bool IsNight(string outcome) => outcome is Hrv or RestingHr or Sleep;

    public static string MethodOf(string outcome) => outcome switch { Hrv => HrvMethod, RestingHr => RestingHrMethod, _ => SleepMethod };

    /// <summary>Caffeine only counts from this local hour: earlier in the day it's mostly gone by bedtime (Gardiner et al. 2023).</summary>
    public const int CaffeineFromHour = 14;
    /// <summary>A session that ends this close to falling asleep counts as one right before bed.</summary>
    public static readonly TimeSpan SessionBeforeBed = TimeSpan.FromHours(3);
    /// <summary>A longer gap since the last food entry says more about what wasn't logged than about the evening.</summary>
    public const double MaxHoursSinceMeal = 16;

    // The effect is given per this much more of it.
    public const double AlcoholStepG = 10;
    public const double CaffeineStepMg = 100;
    public const double LastMealStepHours = 1;
    public const double StepsStep = 2000;

    /// <summary>A sleep that ends after this local time is a nap, not the night.</summary>
    public static readonly TimeSpan NapFrom = TimeSpan.FromHours(12);

    /// <summary>A slope predictor needs this many days with some and this many without before it says anything.</summary>
    private const int MinDaysEach = InsightEngine.MinGroupDays;

    /// <summary>Everything a night needs, already gathered, so what is worked out from it stays pure.</summary>
    /// <param name="Hrv">RMSSD in ms per wake date.</param>
    /// <param name="RestingHr">Resting heart rate per wake date.</param>
    /// <param name="Nights">The night's sleep per wake date: when it started and the minutes asleep.</param>
    /// <param name="Food">Food days by date.</param>
    /// <param name="Steps">Steps per date.</param>
    /// <param name="SessionEnds">When each training session ended, UTC.</param>
    public sealed record Data(
        IReadOnlyDictionary<DateOnly, double> Hrv, IReadOnlyDictionary<DateOnly, double> RestingHr,
        IReadOnlyDictionary<DateOnly, (DateTime StartUtc, double AsleepMin)> Nights,
        IReadOnlyDictionary<DateOnly, FoodDay> Food, IReadOnlyDictionary<DateOnly, double> Steps, IReadOnlyCollection<DateTime> SessionEnds)
    {
        /// <summary>The same without the nights that end on such a day; what the days before them held stays.</summary>
        public Data Without(Func<DateOnly, bool> day) => this with
        {
            Hrv = Hrv.Where(v => !day(v.Key)).ToDictionary(v => v.Key, v => v.Value),
            RestingHr = RestingHr.Where(v => !day(v.Key)).ToDictionary(v => v.Key, v => v.Value),
            Nights = Nights.Where(v => !day(v.Key)).ToDictionary(v => v.Key, v => v.Value),
        };
    }

    /// <summary>The questions to ask the engine: each night outcome with the predictors that apply, and those predictors for the output.</summary>
    public static (List<(Outcome, List<Predictor>)> Questions, List<Predictor> Predictors, HashSet<DateOnly> Dates) Questions(
        Data data, TimeZoneInfo zone, bool food, bool session, bool hrvOn, bool sleepOn, bool steps, Predictor? movement)
    {
        var predictors = new List<Predictor>();
        if (food) predictors.AddRange(FoodPredictors(data, zone));
        if (session && SessionBeforeBedPredictor(data) is { } late) predictors.Add(late);
        if (steps && Slope(Steps, data.Steps.ToDictionary(d => d.Key.AddDays(1), d => d.Value), StepsStep) is { } walked)
            predictors.Add(walked);
        if (movement is not null) predictors.Add(movement);

        var questions = new List<(Outcome, List<Predictor>)>();
        void Ask(string key, IReadOnlyDictionary<DateOnly, double> byDay)
        {
            if (byDay.Count < InsightEngine.MinDays) return;
            questions.Add((new Outcome(key, [new PerformanceSeries(byDay)], false), predictors));
        }
        if (hrvOn)
        {
            Ask(Hrv, Ln(data.Hrv));
            Ask(RestingHr, Ln(data.RestingHr));
        }
        if (sleepOn) Ask(Sleep, Ln(data.Nights.ToDictionary(n => n.Key, n => n.Value.AsleepMin)));
        return (questions, predictors, [.. questions.SelectMany(q => q.Item1.Series).SelectMany(s => s.LnByDay.Keys)]);
    }

    private static Dictionary<DateOnly, double> Ln(IReadOnlyDictionary<DateOnly, double> values) =>
        values.Where(v => v.Value > 0).ToDictionary(v => v.Key, v => Math.Log(v.Value));

    /// <summary>Alcohol, caffeine after 14:00 and the hours since the last food entry: complete food days only.</summary>
    private static IEnumerable<Predictor> FoodPredictors(Data data, TimeZoneInfo zone)
    {
        bool Complete(DateOnly d) => data.Food.TryGetValue(d, out var f) && f.Status == FoodDayStatus.Complete && f.Entries.Count > 0;
        // An entry's time only counts when it is on its own day and not midnight (an import without a time).
        bool Timed(FoodEntry e, DateOnly day)
        {
            var local = LocalDays.ToLocal(e.LoggedAt, zone);
            return local.TimeOfDay != TimeSpan.Zero && DateOnly.FromDateTime(local) == day;
        }
        bool AllTimed(DateOnly day) => data.Food[day].Entries.All(e => Timed(e, day));

        Dictionary<DateOnly, double> alcohol = [], caffeine = [], lastMeal = [];
        // Every morning with something measured; falling asleep is only known where the sleep is.
        foreach (var night in data.Hrv.Keys.Concat(data.RestingHr.Keys).Concat(data.Nights.Keys).Distinct())
        {
            var day = night.AddDays(-1);
            if (!Complete(day)) continue;
            var entries = data.Food[day].Entries;
            alcohol[night] = (double)entries.Sum(e => e.Nutrients["alcohol"] ?? 0);
            if (!AllTimed(day)) continue;
            caffeine[night] = (double)entries.Where(e => LocalDays.ToLocal(e.LoggedAt, zone).Hour >= CaffeineFromHour)
                .Sum(e => e.Nutrients["caffeine"] ?? 0);

            if (!data.Nights.TryGetValue(night, out var sleep)) continue;
            // Entries after midnight, before falling asleep, are on the morning's own food day.
            var eaten = entries.Select(e => e.LoggedAt).ToList();
            if (data.Food.TryGetValue(night, out var morning))
            {
                if (!morning.Entries.Where(e => e.LoggedAt < sleep.StartUtc).All(e => Timed(e, night))) continue;
                eaten.AddRange(morning.Entries.Where(e => e.LoggedAt < sleep.StartUtc).Select(e => e.LoggedAt));
            }
            var gap = (sleep.StartUtc - eaten.Max()).TotalHours;
            if (gap is >= 0 and <= MaxHoursSinceMeal) lastMeal[night] = gap;
        }

        // Nothing logged on enough days, or the same amount every day: nothing to compare.
        if (Slope(Alcohol, alcohol, AlcoholStepG, needsSome: true) is { } a) yield return a;
        if (Slope(Caffeine, caffeine, CaffeineStepMg, needsSome: true) is { } c) yield return c;
        if (Slope(LastMeal, lastMeal, LastMealStepHours) is { } m) yield return m;
    }

    /// <summary>Whether a session ended within 3 hours before falling asleep.</summary>
    private static Predictor? SessionBeforeBedPredictor(Data data)
    {
        var byNight = data.Nights.ToDictionary(n => n.Key, n =>
            data.SessionEnds.Any(end => end <= n.Value.StartUtc && n.Value.StartUtc - end <= SessionBeforeBed) ? 1d : 0);
        var late = byNight.Values.Count(v => v == 1);
        return late >= MinDaysEach && byNight.Count - late >= MinDaysEach ? new Predictor(LateSession, PredictorKind.Grouped, byNight) : null;
    }

    private static Predictor? Slope(string key, Dictionary<DateOnly, double> byNight, double step, bool needsSome = false)
    {
        if (byNight.Count < InsightEngine.MinDays) return null;
        // Of alcohol and caffeine most days have none, but the days with some are what is compared.
        if (needsSome && (byNight.Values.Count(v => v > 0) < MinDaysEach || byNight.Values.Count(v => v == 0) < MinDaysEach)) return null;
        return byNight.Values.Distinct().Count() < 2 ? null : new Predictor(key, PredictorKind.Slope, byNight, step);
    }

    /// <summary>The records for the nights from <paramref name="from"/> to <paramref name="to"/>, as <see cref="Data"/>.</summary>
    public static async Task<Data> Load(
        IUnitOfWork uow, User user, DateOnly from, DateOnly to, bool food, IReadOnlyCollection<DateTime> sessionEnds, CancellationToken ct)
    {
        var heart = await uow.Repo<IHeartMetricsRepository>().ForUser(user.Id, from, to, ct);
        var sleep = await uow.Repo<ISleepSessionRepository>().ForUser(user.Id, from, to, ct);
        var activity = await uow.Repo<IDailyActivityRepository>().ForUser(user.Id, from.AddDays(-1), to, ct);
        var foodDays = food ? await uow.Repo<IFoodDayRepository>().ForUser(user.Id, from.AddDays(-1), to, ct) : [];

        // Only the night: a sleep that ends after noon is a nap.
        var nights = HealthSourcePriority.PreferredSleepPerDay(sleep)
            .Where(s => s.EndUtc.AddMinutes(s.UtcOffsetMinutes).TimeOfDay < NapFrom && s.AsleepMin > 0)
            .GroupBy(s => s.Date)
            .ToDictionary(g => g.Key, g => (g.Min(s => s.StartUtc), (double)g.Sum(s => s.AsleepMin)));
        return new Data(
            OneSource(heart, h => h.HrvRmssdMs is { } v ? (double)v : null), OneSource(heart, h => h.RestingHr),
            nights, foodDays.ToDictionary(d => d.Date), PerDay(activity), sessionEnds);
    }

    /// <summary>One source's readings, the one with the most: sources measure on their own scale, so they aren't mixed.</summary>
    private static Dictionary<DateOnly, double> OneSource(IEnumerable<HeartMetrics> records, Func<HeartMetrics, double?> value) =>
        GetReadiness.BySource(records, value).OrderByDescending(s => s.Value.Count).ThenBy(s => HealthSourcePriority.Rank(s.Key))
            .FirstOrDefault().Value?.ToDictionary(r => r.Date, r => r.Value) ?? [];

    private static Dictionary<DateOnly, double> PerDay(IEnumerable<DailyActivity> activity) =>
        activity.Where(a => a.Steps is not null).GroupBy(a => a.Date)
            .ToDictionary(g => g.Key, g => (double)g.OrderBy(a => HealthSourcePriority.Rank(a.Source)).First().Steps!.Value);
}

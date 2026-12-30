using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Application.Injuries;
using Bloom.Application.Routes;
using Bloom.Application.SickDays;
using Bloom.Application.TrainingLoad;
using Bloom.Application.Users;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Health;
using Bloom.Domain.Insights;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Insights;

/// <param name="Today">The client's date.</param>
public sealed record GetAssociationsInput(DateOnly Today);

/// <param name="Associations">Null when Training science or Insights is switched off.</param>
public sealed record GetAssociationsOutput(AssociationsData? Associations);

/// <param name="State">NotEnoughData, NoneFound or Found.</param>
/// <param name="Days">The most training days there are with both a performance and something to compare it with.</param>
/// <param name="NeededDays">How many that takes.</param>
/// <param name="Tested">How many relationships were looked at.</param>
/// <param name="Insights">The surest first, without the dismissed ones.</param>
/// <param name="Detectable">Per pair tested without an insight: how big a link its data could have found. Empty without enough data.</param>
/// <param name="RunningNeeds">
/// What running insights still need, RestingHr and/or MaxHr (#313): only when there are enough runs to go by. Empty otherwise.
/// </param>
public sealed record AssociationsData(
    string State, int Days, int NeededDays, int Tested, IReadOnlyList<InsightData> Insights, IReadOnlyList<DetectableInsight> Detectable,
    IReadOnlyList<string> RunningNeeds);

/// <summary>The smallest link a pair's data could have found (80% power, a careful estimate); there was none, or none this size.</summary>
/// <param name="Effect">Always positive: found in either direction, in <see cref="Unit"/>.</param>
/// <param name="Unit">Percent or SecondsPerKm.</param>
/// <param name="Step">Like <see cref="InsightData.Step"/>.</param>
/// <param name="StepUnit">Like <see cref="InsightData.StepUnit"/>.</param>
public sealed record DetectableInsight(
    string Outcome, string Predictor, double Effect, string Unit, double? Step, string? StepUnit, InsightTopic? Topic);

/// <summary>Something that goes together with how this person performs; not necessarily its cause.</summary>
/// <param name="Outcome">Strength, Volume, RunningPace, or a night: NightHrv, NightRestingHr or NightSleep (#322).</param>
/// <param name="Predictor">
/// HrvVsNormal, RestingHrVsNormal, SleepLastNight, SleepThreeNights, CheckInFatigue, CheckInSleepQuality,
/// CheckInSoreness, CheckInStress, CheckInMood, Temperature (runs only), TrainingFatigue, SessionReadinessLow, LaterThanUsual, CarbsDayBefore, KcalDayBefore, ProteinWeek or
/// DeficitWeek; for the nights AlcoholDayBefore, CaffeineAfternoon, HoursSinceLastMeal, SessionBeforeBed or StepsDayBefore; for both MovementDayBefore.
/// </param>
/// <param name="Effect">How much the outcome differs, in <see cref="Unit"/>.</param>
/// <param name="Low">Bottom of the 90% confidence interval.</param>
/// <param name="High">Top of the 90% confidence interval.</param>
/// <param name="Unit">Percent (of the estimated one rep max) or SecondsPerKm (negative is faster).</param>
/// <param name="Better">The effect is an improvement.</param>
/// <param name="Step">What the effect is for: this much more of the predictor; null when it compares two groups of days.</param>
/// <param name="StepUnit">Percent (HRV), Bpm, Hours, Minutes, Points, Load, Grams, Milligrams, Steps, Kcal, GramsPerKg or Degrees; null when it compares two groups of days.</param>
/// <param name="Days">Training days it's based on.</param>
/// <param name="GroupDays">How many of those the predictor is true for; null without groups.</param>
/// <param name="From">The first of those days.</param>
/// <param name="To">The last of those days.</param>
/// <param name="Method">How it's worked out: /methods#&lt;method&gt;.</param>
/// <param name="Topic">The topic that switches it off; null when it has none.</param>
/// <param name="Useful">What this person said of it; null when they didn't.</param>
/// <param name="Points">The days behind it, oldest first.</param>
/// <param name="Weeks">How many weekly looks in a row it passed, at least 2 and at most 8.</param>
/// <param name="Steady">It passed 8 weeks in a row; otherwise it's an early sign.</param>
/// <param name="Exaggeration">It only just passed, so it's probably this many times too big (from 1.25; 3 means 3 or more); null when it's clear.</param>
public sealed record InsightData(
    string Outcome, string Predictor, double Effect, double Low, double High, string Unit, bool Better,
    double? Step, string? StepUnit, int Days, int? GroupDays, DateOnly From, DateOnly To, string Method,
    InsightTopic? Topic, bool? Useful, IReadOnlyList<InsightPoint> Points, int Weeks, bool Steady, double? Exaggeration);

/// <summary>One training day, with the predictor and the performance.</summary>
/// <param name="X">Two groups: 1 if the predictor is true that day, else 0. Otherwise how far it was from its own trend, in <see cref="InsightData.StepUnit"/>.</param>
/// <param name="Y">How far the performance was from its own trend, in <see cref="InsightData.Unit"/>.</param>
public sealed record InsightPoint(DateOnly Date, double X, double Y);

/// <summary>
/// What goes together with how someone performs (#90): gathers the last year and hands it to <see cref="InsightEngine"/>.
/// Worked out when asked and never stored, so insights change and disappear along with the data. Only data from before this
/// week's Monday counts, so they stay the same all week, and an insight has to pass with last week's data too (#247): then
/// it's an early sign, and after 8 weeks in a row steady. Earlier weeks are only worked out while that could still change.
/// </summary>
public class GetAssociations(
    IUnitOfWork uow, ICurrentUser currentUser, ITrainingSetsQuery setsQuery,
    IUseCase<GetTrainingLoadInput, GetTrainingLoadOutput> trainingLoad, ReadinessOptions readiness)
    : IUseCase<GetAssociationsInput, GetAssociationsOutput>
{
    public const int WindowDays = 365;
    public const string StrengthMethod = "insights-strength";
    public const string RunningMethod = "insights-running";
    public const string VolumeMethod = "insights-volume";

    private const string Strength = "Strength";
    private const string RunningPace = "RunningPace";
    private const string Volume = "Volume";
    private const string Temperature = "Temperature";
    private const string HrvVsNormal = "HrvVsNormal";
    private const string RestingHrVsNormal = "RestingHrVsNormal";
    private const string SessionReadinessLow = "SessionReadinessLow";
    /// <summary>The effect of temperature is given per this many degrees.</summary>
    private const double DegreeStep = 5;

    /// <summary>The one rep max estimate is only good for sets up to this many reps.</summary>
    private const int MaxReps = 10;
    /// <summary>The most reps in reserve of a set that counts towards strength, where RIR is logged.</summary>
    internal const int MaxRir = 3;
    /// <summary>A lift done less often has no trend of its own.</summary>
    private const int MinSeriesDays = 8;
    /// <summary>Sets of up to this many reps are the heavy band, more the light one (#315).</summary>
    internal const int HeavyReps = 5;
    /// <summary>A lift is only split into rep bands when each has this many days.</summary>
    internal const int MinBandDays = InsightEngine.MinDays;
    /// <summary>A day this far (in ln) from the usual of the weeks around it wasn't an attempt, or is a typo.</summary>
    private const double MaxDeviation = 0.2;
    /// <summary>The heart rate takes a while to settle.</summary>
    private const double MinRunSeconds = 600;
    private const double MinRunMetres = 1000;
    /// <summary>The least share of the heart rate reserve a day's runs take to count.</summary>
    private const double MinReserve = 0.2;

    public async Task<GetAssociationsOutput> Execute(GetAssociationsInput input, CancellationToken ct = default)
    {
        if (input.Today.Year is < 2000 or > 9000) throw new BloomGeneralException("'today' must be today's date.");
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var user = found.Value;
        var p = user.Preferences;
        if (!p.TrainingScienceModule || !p.Insights) return new GetAssociationsOutput(null);

        var monday = input.Today.AddDays(-(((int)input.Today.DayOfWeek + 6) % 7));
        // One resting and maximum heart rate for every week looked at, so the weeks measure running alike.
        var effort = p.CardioModule ? await Effort(user, monday.AddDays(-1), ct) : null;
        var sick = await SickDaySet.Of(uow, user, ct);
        var injured = await InjurySet.Of(uow, user, ct);
        // The newest first; a week further back only while one of this week's insights has passed every week so far.
        var thisWeek = await Analyse(user, monday.AddDays(-1), effort, sick, injured, ct);
        List<EngineResult> weeks = [thisWeek.Result];
        while (InsightEngine.StillInARow(weeks))
            weeks.Add((await Analyse(user, monday.AddDays(-1 - 7 * weeks.Count), effort, sick, injured, ct)).Result);
        var result = InsightEngine.InARow(weeks);

        List<InsightData> insights = result.Associations.Count == 0 ? [] : WithFeedback(
            OnePerTopic(result.Associations).Select(a => Describe(a, thisWeek.Predictors, thisWeek.Pace)), await uow.Repo<IInsightFeedbackRepository>().ForUser(user.Id, ct));
        return new GetAssociationsOutput(new AssociationsData(
            result.Tested == 0 ? "NotEnoughData" : result.Associations.Count == 0 ? "NoneFound" : "Found",
            result.MostDays, InsightEngine.MinDays, result.Tested, insights,
            [.. (result.Detectable ?? []).Select(d => Detectable(d, thisWeek.Predictors, thisWeek.Pace))],
            thisWeek.RunDays >= MinSeriesDays ? RunningNeeds(effort) : []));
    }

    /// <summary>The resting and maximum heart rate running is measured against (#313).</summary>
    private sealed record HeartRateReserve(int? Rest, int? Max)
    {
        public bool Known => Rest is { } rest && Max is { } max && rest < max;
    }

    /// <summary>
    /// The maximum heart rate of the zones in use (set, or worked out from activities or age); the resting one set there, else
    /// the median of what devices measured lately, as for training load.
    /// </summary>
    private async Task<HeartRateReserve> Effort(User user, DateOnly to, CancellationToken ct)
    {
        var zones = await AutomaticZones.InUse(uow, user, to, ct);
        var rest = zones.RestingHr ?? (user.Preferences.HealthDataModule ? await AutomaticZones.TypicalRestingHr(uow, user.Id, to, ct) : null);
        return new HeartRateReserve(rest, zones.MaxHr);
    }

    /// <summary>What's missing for running insights; a resting heart rate at or above the max is no use either.</summary>
    private static List<string> RunningNeeds(HeartRateReserve? effort) => effort switch
    {
        null or { Known: true } => [],
        { Rest: null, Max: null } => ["RestingHr", "MaxHr"],
        { Max: null } => ["MaxHr"],
        _ => ["RestingHr"],
    };

    /// <summary>The engine on the year up to and including <paramref name="to"/>, as if nothing came after.</summary>
    private async Task<(EngineResult Result, List<Predictor> Predictors, double Pace, int RunDays)> Analyse(User user, DateOnly to, HeartRateReserve? effort, SickDaySet sick, InjurySet injured, CancellationToken ct)
    {
        var p = user.Preferences;
        var from = to.AddDays(-WindowDays);
        var sets = (await setsQuery.Fetch(user.Id.Value, WorkoutKinds.Workout, from.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), ct))
            .Where(s => s.Day <= to).ToList();
        var zone = LocalDays.ZoneOf(user);
        var runs = effort is null ? [] : await Runs(user.Id, from, to, zone, ct);
        // Where a session ended, for the nights: before heart rates are required of the runs.
        var sessionEnds = SessionEnds(sets, runs);
        var runDays = runs.Select(r => LocalDays.Of(r.StartedAt, zone)).Distinct().Count();
        // Without both heart rates there is no telling a fitter run from a harder one: no running insights.
        if (effort is not { Known: true }) runs = [];

        // Sick days are no performance to learn from (#395), nor is a lift held back by an injury (#396); how long they were training still is.
        var allSets = sets;
        sets = [.. sets.Where(s => !injured.Affects(s.ExerciseId, s.Day))];
        if (sick.Any)
        {
            sets = [.. sets.Where(s => !sick.Contains(s.Day))];
            runs = [.. runs.Where(r => !sick.Contains(LocalDays.Of(r.StartedAt, zone)))];
        }

        Outcome strength = new(Strength, StrengthSeries(sets));
        Outcome running = new(RunningPace, RunningSeries(runs, zone, effort));
        var liftedAt = sets.Where(s => s.Type != ExerciseType.Cardio).Select(s => LocalDays.ToLocal(s.LoggedAt, zone));
        var days = strength.Series.Concat(running.Series).SelectMany(s => s.LnByDay.Keys).ToHashSet();
        var movement = p.HealthDataModule && !p.MutedInsightTopics.Contains(InsightTopic.Movement)
            ? MovementPredictor.From(await uow.Repo<IDailyActivityRepository>().ForUser(user.Id, from, to, ct), allSets)
            : null;
        var (night, nightPredictors, nightDates) = await Nights(user, sessionEnds, zone, from, to, movement, sick, ct);
        var fatigue = days.Count == 0 && nightDates.Count == 0 ? [] : await Fatigue([.. days, .. nightDates], from, to, ct);
        var shared = days.Count == 0 ? [] : await Predictors(user, days, fatigue, from, to, sick, ct);
        if (days.Count > 0 && movement is not null) shared.Add(movement);

        var food = days.Count > 0 && p.NutritionModule && !p.MutedInsightTopics.Contains(InsightTopic.Nutrition)
            ? await NutritionPredictors.ForDays(uow, user, days, from, to, ct)
            : [];
        // Volume is only compared with what was eaten.
        Outcome volume = new(Volume, food.Count > 0 ? VolumeSeries(sets) : []);

        // Heat only matters to what is done outside: the runs' own weather (#94).
        List<Predictor> heat = p.MutedInsightTopics.Contains(InsightTopic.Weather) ? [] : [ApparentTemperature(runs, zone)];

        // With weight suggestions on, a low readiness day holds the suggested weight back, and the lighter set then reads as
        // a weaker day: 91% of simulated people who followed it got "about 1% weaker" with their strength unchanged. Only a
        // lift with reps in reserve logged tells a held-back set from a weak one, so only those are asked about it.
        var low = p.AdjustedWeightSuggestions ? shared.Find(x => x.Key == SessionReadinessLow) : null;
        var rirLogged = sets.GroupBy(s => s.ExerciseId).Where(RirIsLogged).Select(g => g.Key).ToHashSet();
        List<(Outcome, List<Predictor>)> questions =
        [
            // The usual time differs between lifting and running, so each outcome has its own.
            (strength, [.. shared.Where(x => x != low), .. food, LaterThanUsual(liftedAt)]),
            (running, [.. shared, .. heat, LaterThanUsual(runs.Select(r => LocalDays.ToLocal(r.StartedAt, zone)))]),
            (volume, [.. food.Where(f => f.Key != NutritionPredictors.ProteinWeek)]),
        ];
        if (low is not null) questions.Add((new Outcome(Strength, StrengthSeries(sets.Where(s => rirLogged.Contains(s.ExerciseId)))), [low]));
        var load = fatigue.Count == 0 ? null : new Predictor("TrainingFatigue", PredictorKind.Slope, fatigue);
        // The nights are their own family at a stricter rate (see NightFalseDiscoveryRate).
        var result = InsightEngine.Find(questions, adjustment: load);
        if (night.Count > 0) result = InsightEngine.Combine(result, InsightEngine.Find(night, InsightEngine.NightFalseDiscoveryRate, load));

        var pace = runs.Count == 0 ? 0 : Median(runs.Select(r => r.MovingSeconds!.Value / (r.DistanceM / 1000)));
        return (result, [.. shared, .. food, .. heat, .. nightPredictors], pace, runDays);
    }

    /// <summary>When each session ended (UTC): the last set of a workout plus how long it took, and a run's start plus its moving time.</summary>
    private static List<DateTime> SessionEnds(IEnumerable<TrainingSetData> sets, IEnumerable<RouteEffort> runs) =>
    [
        .. sets.GroupBy(s => s.WorkoutId).Select(w => w.Max(s => s.LoggedAt + (s.Duration ?? TimeSpan.Zero))),
        .. runs.Where(r => r.MovingSeconds is not null).Select(r => r.StartedAt.AddSeconds(r.MovingSeconds!.Value)),
    ];

    /// <summary>The nights as outcomes (#322), with the predictors for them and the dates they cover; nothing without Health data.</summary>
    private async Task<(List<(Outcome, List<Predictor>)> Questions, List<Predictor> Predictors, HashSet<DateOnly> Dates)> Nights(
        User user, List<DateTime> sessionEnds, TimeZoneInfo zone, DateOnly from, DateOnly to, Predictor? movement, SickDaySet sick, CancellationToken ct)
    {
        var p = user.Preferences;
        var muted = p.MutedInsightTopics;
        var (hrvOn, sleepOn) = (!muted.Contains(InsightTopic.Hrv), !muted.Contains(InsightTopic.Sleep));
        if (!p.HealthDataModule || !(hrvOn || sleepOn)) return ([], [], []);
        var food = p.NutritionModule && !muted.Contains(InsightTopic.Nutrition);
        var data = await NightInsights.Load(uow, user, from, to, food, sessionEnds, ct);
        if (sick.Any) data = data.Without(sick.Contains);
        return NightInsights.Questions(data, zone, food, !muted.Contains(InsightTopic.Load), hrvOn, sleepOn, steps: !muted.Contains(InsightTopic.Movement), movement);
    }

    /// <summary>
    /// Several predictors say almost the same (last night's sleep, three nights', the check-in's sleep quality): the one with the
    /// lowest p-value per outcome and topic (#250). All were tested, so the false discovery rate stays as it was.
    /// </summary>
    internal static IEnumerable<Association> OnePerTopic(IEnumerable<Association> found) =>
        // The night's predictors don't say the same: alcohol and caffeine are each shown (#322). Only steps and movement do.
        found.GroupBy(a => (a.Outcome, Topic: NightInsights.IsNight(a.Outcome) && Topics[a.Predictor] != InsightTopic.Movement ? a.Predictor : Topics[a.Predictor]?.ToString() ?? a.Predictor)).Select(g => g.MinBy(a => a.PValue)!).OrderBy(a => a.PValue);

    private static List<InsightData> WithFeedback(IEnumerable<InsightData> insights, IReadOnlyList<InsightFeedback> feedback) =>
        [.. insights
            .Select(i => (Insight: i, Feedback: feedback.SingleOrDefault(f => f.Outcome == i.Outcome && f.Predictor == i.Predictor)))
            // Per unit of the predictor, as the step of training fatigue moves along with the data.
            .Where(x => x.Feedback?.Hides(x.Insight.Effect / (x.Insight.Step ?? 1)) != true)
            .Select(x => x.Insight with { Useful = x.Feedback?.Useful })];

    /// <summary>The insights there can be, each with the topic that switches it off.</summary>
    private static readonly Dictionary<string, InsightTopic?> Topics = new()
    {
        [SessionReadinessLow] = InsightTopic.Readiness,
        [HrvVsNormal] = InsightTopic.Hrv,
        [RestingHrVsNormal] = InsightTopic.Hrv,
        ["SleepLastNight"] = InsightTopic.Sleep,
        ["SleepThreeNights"] = InsightTopic.Sleep,
        ["CheckInFatigue"] = InsightTopic.CheckIn,
        ["CheckInSleepQuality"] = InsightTopic.CheckIn,
        ["CheckInSoreness"] = InsightTopic.CheckIn,
        ["CheckInStress"] = InsightTopic.CheckIn,
        ["CheckInMood"] = InsightTopic.CheckIn,
        ["TrainingFatigue"] = InsightTopic.Load,
        [Temperature] = InsightTopic.Weather,
        ["LaterThanUsual"] = null,
        [NutritionPredictors.CarbsDayBefore] = InsightTopic.Nutrition,
        [NutritionPredictors.KcalDayBefore] = InsightTopic.Nutrition,
        [NutritionPredictors.ProteinWeek] = InsightTopic.Nutrition,
        [NutritionPredictors.DeficitWeek] = InsightTopic.Nutrition,
        [NightInsights.Alcohol] = InsightTopic.Nutrition,
        [NightInsights.Caffeine] = InsightTopic.Nutrition,
        [NightInsights.LastMeal] = InsightTopic.Nutrition,
        [NightInsights.LateSession] = InsightTopic.Load,
        [NightInsights.Steps] = InsightTopic.Movement,
        [MovementPredictor.Key] = InsightTopic.Movement,
    };

    internal static bool IsInsight(string outcome, string predictor) =>
        (outcome is Strength or RunningPace or Volume || NightInsights.IsNight(outcome)) && Topics.ContainsKey(predictor);

    // ── Performance ──

    /// <summary>Per lift (and rep band, where it splits): the day's best estimated one rep max.</summary>
    private static List<PerformanceSeries> StrengthSeries(IEnumerable<TrainingSetData> sets) =>
        [.. StrengthByBand(sets).Values.SelectMany(bands => bands).Where(d => d.Count >= MinSeriesDays).Select(d => new PerformanceSeries(d))];

    /// <summary>
    /// The ln of each lift's best estimated one rep max per day, without the days that weren't an attempt: one series per rep band (up to <see cref="HeavyReps"/> reps, and more) where each band
    /// has <see cref="MinBandDays"/> days, else the lift's one series (#315). The formula reads sets of different rep ranges
    /// a few percent apart (Nuzzo et al. 2024); each band having its own trend takes that out. With heavy days after a good
    /// night, one series per lift showed a sleep link for 98% of simulated people with the formula 2% apart, per band 1%.
    /// </summary>
    internal static Dictionary<Guid, List<Dictionary<DateOnly, double>>> StrengthByBand(IEnumerable<TrainingSetData> sets) =>
        StrengthSets(sets).ToDictionary(lift => lift.Key, lift =>
        {
            var (heavy, light) = (Best(lift.Value.Where(s => s.Reps <= HeavyReps)), Best(lift.Value.Where(s => s.Reps > HeavyReps)));
            return heavy.Count >= MinBandDays && light.Count >= MinBandDays ? [heavy, light] : new List<Dictionary<DateOnly, double>> { Best(lift.Value) };
        });

    /// <summary>Per lift, the sets that say something about its strength.</summary>
    private static Dictionary<Guid, List<TrainingSetData>> StrengthSets(IEnumerable<TrainingSetData> sets) =>
        sets.Where(s => InsightSeries.IsWorking(s) && s.Type != ExerciseType.Cardio && s.TotalKg is > 0 && s.Reps is > 0 and <= MaxReps)
            .GroupBy(s => s.ExerciseId)
            .ToDictionary(lift => lift.Key, lift => NearFailure(lift).ToList());

    private static Dictionary<DateOnly, double> Best(IEnumerable<TrainingSetData> sets) =>
        Attempts(sets.GroupBy(s => s.Day).ToDictionary(d => d.Key, d => Math.Log((double)d.Max(s => InsightSeries.E1rm(InsightSeries.Kg(s), s.Reps!.Value, s.Rir)))));

    /// <summary>
    /// A set far from failure says little about what someone could lift that day (RIR is misjudged by about a rep, more the
    /// further away; Halperin et al. 2022), and an easy day isn't a weak day (#251). On a lift with RIR logged on enough
    /// days only sets with at most <see cref="MaxRir"/> count, and a day without one isn't a data point. Where RIR is
    /// rarely logged there is no telling, so every set counts.
    /// </summary>
    private static IEnumerable<TrainingSetData> NearFailure(IEnumerable<TrainingSetData> lift)
    {
        var sets = lift.ToList();
        return RirIsLogged(sets) ? sets.Where(s => s.Rir is <= MaxRir) : sets;
    }

    /// <summary>Reps in reserve are logged on enough days of a lift to go by.</summary>
    private static bool RirIsLogged(IEnumerable<TrainingSetData> lift) => lift.Where(s => s.Rir is not null).Select(s => s.Day).Distinct().Count() >= MinSeriesDays;

    /// <summary>Per lift: the day's working weight times reps.</summary>
    private static List<PerformanceSeries> VolumeSeries(IEnumerable<TrainingSetData> sets) =>
        [.. sets.Where(s => InsightSeries.IsWorking(s) && s.Type != ExerciseType.Cardio && s.TotalKg is > 0 && s.Reps is > 0)
            .GroupBy(s => s.ExerciseId)
            .Select(lift => lift.GroupBy(s => s.Day)
                .ToDictionary(d => d.Key, d => Math.Log((double)d.Sum(s => InsightSeries.Kg(s) * s.Reps!.Value))))
            .Where(d => d.Count >= MinSeriesDays)
            .Select(d => new PerformanceSeries(d))];

    /// <summary>
    /// The ln of the speed (m/min) per heart rate reserve, (HR − rest) / (max − rest) (Vesterinen et al. 2014). The heart
    /// rate rises with speed in a straight line from about the resting heart rate, so this stays put when someone just runs
    /// faster or slower, and rises when they run faster for the same effort (#313). Metres per heartbeat rose with pace alone.
    /// Null below <see cref="MinReserve"/>, where a beat or two either way changes it by a lot.
    /// </summary>
    internal static double? RunningEconomy(double metres, double seconds, double avgHr, int restingHr, int maxHr)
    {
        var reserve = (avgHr - restingHr) / (maxHr - restingHr);
        return reserve < MinReserve ? null : Math.Log(metres / (seconds / 60) / reserve);
    }

    /// <summary>Per day: the speed of its runs for the share of the heart rate reserve they took (<see cref="RunningEconomy"/>).</summary>
    private static List<PerformanceSeries> RunningSeries(IEnumerable<RouteEffort> runs, TimeZoneInfo zone, HeartRateReserve? effort)
    {
        if (effort is not { Rest: { } rest, Max: { } max }) return [];
        var byDay = Attempts(runs.GroupBy(r => LocalDays.Of(r.StartedAt, zone))
            .Select(g => (Day: g.Key, Ln: RunningEconomy(g.Sum(r => r.DistanceM), g.Sum(r => r.MovingSeconds!.Value),
                // The day's heart rate, weighted by time.
                g.Sum(r => r.AvgHr!.Value * r.MovingSeconds!.Value) / g.Sum(r => r.MovingSeconds!.Value), rest, max)))
            .Where(d => d.Ln is not null).ToDictionary(d => d.Day, d => d.Ln!.Value));
        return byDay.Count < MinSeriesDays ? [] : [new PerformanceSeries(byDay)];
    }

    private async Task<List<RouteEffort>> Runs(UserId userId, DateOnly from, DateOnly to, TimeZoneInfo zone, CancellationToken ct) =>
        [.. (await uow.Repo<IActivityRouteRepository>().EffortsOf(userId, WorkoutKinds.Workout, ct))
            .Where(r => LocalDays.Of(r.StartedAt, zone) >= from && LocalDays.Of(r.StartedAt, zone) <= to
                        && (r.EffortBasis ?? BestEffortCatalogue.SportOf(r.Sport).ToString()) == nameof(EffortSport.Running)
                        && r is { MovingSeconds: >= MinRunSeconds, DistanceM: >= MinRunMetres, AvgHr: > 0 })];

    private static Dictionary<DateOnly, double> Attempts(Dictionary<DateOnly, double> byDay) =>
        byDay.Where(d => Math.Abs(d.Value - Median(byDay
                .Where(o => Math.Abs(o.Key.DayNumber - d.Key.DayNumber) <= InsightEngine.TrendDays).Select(o => o.Value))) <= MaxDeviation)
            .ToDictionary(d => d.Key, d => d.Value);

    // ── Predictors ──

    private async Task<List<Predictor>> Predictors(User user, HashSet<DateOnly> days, Dictionary<DateOnly, double> fatigue, DateOnly from, DateOnly to, SickDaySet sick, CancellationToken ct)
    {
        var p = user.Preferences;
        var muted = p.MutedInsightTopics;
        var predictors = new List<Predictor>();

        if (p.HealthDataModule && !muted.Contains(InsightTopic.Hrv))
        {
            var heart = await uow.Repo<IHeartMetricsRepository>().ForUser(user.Id, from.AddDays(-ReadinessMath.WindowDays), to, ct);
            // HRV is compared in ln, so 100 times the difference is about a percentage.
            var hrv = VsNormal(GetReadiness.BySource(heart, h => h.HrvRmssdMs is { } v ? Math.Log((double)v) : null), days, 100, sick);
            if (PerStandardDeviation(HrvVsNormal, hrv) is { } byHrv) predictors.Add(byHrv);
            var restingHr = VsNormal(GetReadiness.BySource(heart, h => h.RestingHr), days, 1, sick);
            if (PerStandardDeviation(RestingHrVsNormal, restingHr) is { } byRestingHr) predictors.Add(byRestingHr);
        }

        if (p.HealthDataModule && !muted.Contains(InsightTopic.Sleep))
        {
            var sessions = await uow.Repo<ISleepSessionRepository>().ForUser(user.Id, from.AddDays(-2), to, ct);
            // Only the night counts: a sleep that ends after noon is a nap, and a nap after training isn't last night's sleep.
            var hours = HealthSourcePriority.PreferredSleepPerDay(sessions)
                .Where(s => s.EndUtc.AddMinutes(s.UtcOffsetMinutes).TimeOfDay < NapFrom)
                .GroupBy(s => s.Date).ToDictionary(g => g.Key, g => g.Sum(s => s.AsleepMin) / 60.0);
            predictors.Add(Slope("SleepLastNight", hours));
            predictors.Add(Slope("SleepThreeNights", hours.Keys
                .Where(d => hours.ContainsKey(d.AddDays(-1)) && hours.ContainsKey(d.AddDays(-2)))
                .ToDictionary(d => d, d => (hours[d] + hours[d.AddDays(-1)] + hours[d.AddDays(-2)]) / 3)));
        }

        if (p.ReadinessCheckIn != PromptFrequency.Never && !muted.Contains(InsightTopic.CheckIn))
        {
            var checkIns = await uow.Repo<IWellnessCheckInRepository>().ForUser(user.Id, from, to, ct);
            void Item(string key, Func<WellnessCheckIn, int> item) => predictors.Add(Slope(key, checkIns.ToDictionary(c => c.Date, c => (double)item(c))));
            Item("CheckInFatigue", c => c.Fatigue);
            Item("CheckInSleepQuality", c => c.SleepQuality);
            Item("CheckInSoreness", c => c.Soreness);
            Item("CheckInStress", c => c.Stress);
            Item("CheckInMood", c => c.Mood);
        }

        if (!muted.Contains(InsightTopic.Readiness) && (p.HealthDataModule || p.ReadinessCheckIn != PromptFrequency.Never)
            && await LowReadiness(user, days, from, to, sick, ct) is { } low)
            predictors.Add(low);

        if (!muted.Contains(InsightTopic.Load) && PerStandardDeviation("TrainingFatigue", fatigue) is { } byFatigue) predictors.Add(byFatigue);
        return predictors;
    }

    /// <summary>
    /// The training fatigue of the day before each day, the common cause of #250 chosen in advance. Worked out even when the
    /// Load topic is muted, as that only hides its insights. Days without a form are still building up; empty without load.
    /// </summary>
    private async Task<Dictionary<DateOnly, double>> Fatigue(HashSet<DateOnly> days, DateOnly from, DateOnly to, CancellationToken ct) =>
        (await trainingLoad.Execute(new GetTrainingLoadInput(from.AddDays(-1), to), ct)).Load is { } load
            // The day before's, as the session itself adds to today's.
            ? load.Days.Where(d => d.Form is not null && d.Fatigue is not null && days.Contains(d.Date.AddDays(1)))
                .ToDictionary(d => d.Date.AddDays(1), d => d.Fatigue!.Value)
            : [];

    /// <summary>
    /// Whether Bloom's own rule marked the day's readiness as low, the one behind the held-back weights (#254, same as
    /// <c>GetSessionReadiness</c>): objective readiness Low, or the check-in clearly below normal. Grouped, as it's the rule
    /// itself that is being checked. Days without any readiness to judge by are left out.
    /// </summary>
    private async Task<Predictor?> LowReadiness(User user, HashSet<DateOnly> days, DateOnly from, DateOnly to, SickDaySet sick, CancellationToken ct)
    {
        var p = user.Preferences;
        var window = from.AddDays(-ReadinessMath.WindowDays);
        var heart = p.HealthDataModule ? await uow.Repo<IHeartMetricsRepository>().ForUser(user.Id, window, to, ct) : [];
        var sleep = p.HealthDataModule ? await uow.Repo<ISleepSessionRepository>().ForUser(user.Id, window, to, ct) : [];
        var checkIns = p.ReadinessCheckIn != PromptFrequency.Never ? await uow.Repo<IWellnessCheckInRepository>().ForUser(user.Id, window, to, ct) : [];

        var byDay = new Dictionary<DateOnly, double>();
        foreach (var day in days)
        {
            var start = day.AddDays(1 - ReadinessMath.WindowDays);
            var measured = p.HealthDataModule
                ? GetReadiness.From([.. heart.Where(h => h.Date >= start && h.Date <= day)], [.. sleep.Where(s => s.Date >= start && s.Date <= day)], day, readiness, sick).State
                : null;
            var today = checkIns.SingleOrDefault(c => c.Date == day);
            var felt = today is not null && WellnessNorm.BelowNormal(today, [.. checkIns.Where(c => c.Date < day && c.Date >= day.AddDays(-WellnessNorm.WindowDays) && !sick.Contains(c.Date))]) is not null;
            if (measured is not ("Normal" or "Reduced" or "Low") && today is null) continue;
            byDay[day] = measured == "Low" || felt ? 1 : 0;
        }
        return byDay.Count == 0 ? null : new Predictor(SessionReadinessLow, PredictorKind.Grouped, byDay);
    }

    private static Predictor Slope(string key, Dictionary<DateOnly, double> byDay) => new(key, PredictorKind.Slope, byDay);

    /// <summary>
    /// A slope whose effect is given per one rounded SD of it: whole units, or tenths when it's under 1 (a resting heart
    /// rate that barely moves still has a step); null when even that rounds to nothing.
    /// </summary>
    private static Predictor? PerStandardDeviation(string key, Dictionary<DateOnly, double> byDay)
    {
        if (byDay.Count < 2) return null;
        var mean = byDay.Values.Average();
        var raw = Math.Sqrt(byDay.Values.Sum(v => (v - mean) * (v - mean)) / (byDay.Count - 1));
        var sd = raw >= 1 ? Math.Round(raw) : Math.Round(raw, 1);
        return sd > 0 ? new Predictor(key, PredictorKind.Slope, byDay, sd) : null;
    }

    /// <summary>
    /// How far the week up to each day was from the normal of the time (#88). The week, not the morning, chosen in advance:
    /// it is what readiness goes by. Days without a readiness state are left out.
    /// </summary>
    private Dictionary<DateOnly, double> VsNormal(Dictionary<HealthDataSource, List<Reading>> bySource, IEnumerable<DateOnly> days, double scale, SickDaySet sick)
    {
        var byDay = new Dictionary<DateOnly, double>();
        foreach (var day in days)
        {
            var window = bySource
                .Select(s => (s.Key, Value: s.Value.Where(r => r.Date <= day && r.Date > day.AddDays(-ReadinessMath.WindowDays) && !GetReadiness.OutOfBaseline(r.Date, day, sick)).ToList()))
                .Where(s => s.Value.Count > 0).ToDictionary(s => s.Key, s => s.Value);
            if (GetReadiness.Preferred(window, day) is { } source
                && ReadinessMath.Assess(window[source], day, readiness) is { State: not null, Week: { } week, Mean: { } mean })
                byDay[day] = (week - mean) * scale;
        }
        return byDay;
    }

    /// <summary>How warm it felt during the day's runs.</summary>
    private static Predictor ApparentTemperature(IEnumerable<RouteEffort> runs, TimeZoneInfo zone) =>
        new(Temperature, PredictorKind.Slope, runs.Where(r => r.Weather is not null).GroupBy(r => LocalDays.Of(r.StartedAt, zone))
            .ToDictionary(g => g.Key, g => g.Average(r => r.Weather!.ApparentTemperatureC)), DegreeStep);

    /// <summary>How much later than the median a session has to start to count as later. A few minutes is the same time.</summary>
    private const double LaterByHours = 0.5;

    /// <summary>A sleep that ends after this local time is a nap, not the night.</summary>
    private static readonly TimeSpan NapFrom = TimeSpan.FromHours(12);

    /// <summary>
    /// Whether a day's first session was clearly later than half of them are, on the person's own clock: more than
    /// <see cref="LaterByHours"/> after the median is later, at or before it is not, and days in between are left out.
    /// Exactly midnight is an import without a time.
    /// </summary>
    private static Predictor LaterThanUsual(IEnumerable<DateTime> sessions)
    {
        var hours = sessions.Where(s => s.TimeOfDay != TimeSpan.Zero).GroupBy(DateOnly.FromDateTime).ToDictionary(g => g.Key, g => g.Min(s => s.TimeOfDay.TotalHours));
        var usual = hours.Count == 0 ? 0 : Median(hours.Values);
        return new Predictor("LaterThanUsual", PredictorKind.Grouped, hours
            .Where(h => h.Value <= usual || h.Value > usual + LaterByHours)
            .ToDictionary(h => h.Key, h => h.Value > usual ? 1d : 0));
    }

    // ── In words and units ──

    private static InsightData Describe(Association a, List<Predictor> predictors, double pace)
    {
        var slope = predictors.Find(x => x.Key == a.Predictor) is { Kind: PredictorKind.Slope } s ? s : null;
        var running = a.Outcome == RunningPace;
        // More metres per heartbeat is fewer seconds per km at the same heart rate, so the interval turns round.
        var (effect, low, high) = running
            ? (Pace(a.Effect), Pace(a.High), Pace(a.Low))
            : (Percent(a.Effect), Percent(a.Low), Percent(a.High));
        // A lower resting heart rate is the better night.
        var better = a.Outcome == NightInsights.RestingHr ? a.Effect < 0 : a.Effect > 0;
        return new InsightData(a.Outcome, a.Predictor, effect, low, high, running ? "SecondsPerKm" : "Percent", better,
            slope?.Step, slope is null ? null : StepUnit(slope.Key),
            a.Days, a.GroupDays, a.From, a.To,
            NightInsights.IsNight(a.Outcome) ? NightInsights.MethodOf(a.Outcome) : running ? RunningMethod : a.Outcome == Volume ? VolumeMethod : StrengthMethod,
            Topics[a.Predictor], null, [.. a.Points.Select(p => new InsightPoint(p.Date, Math.Round(p.X, 2), running ? Pace(p.Y) : Percent(p.Y)))],
            a.Weeks, a.Weeks >= InsightEngine.SteadyWeeks, a.Exaggeration);

        static double Percent(double ln) => Math.Round((Math.Exp(ln) - 1) * 100, 1);
        double Pace(double ln) => Math.Round(pace * (Math.Exp(-ln) - 1), 1);
    }

    internal static DetectableInsight Detectable(DetectableEffect d, List<Predictor> predictors, double pace)
    {
        var slope = predictors.Find(x => x.Key == d.Predictor) is { Kind: PredictorKind.Slope } s ? s : null;
        var running = d.Outcome == RunningPace;
        return new DetectableInsight(d.Outcome, d.Predictor,
            running ? Math.Round(Math.Abs(pace * (Math.Exp(d.Effect) - 1)), 1) : Math.Round((Math.Exp(Math.Abs(d.Effect)) - 1) * 100, 1),
            running ? "SecondsPerKm" : "Percent", slope?.Step, slope is null ? null : StepUnit(slope.Key), Topics[d.Predictor]);
    }

    private static string StepUnit(string predictor) => predictor switch
    {
        HrvVsNormal => "Percent",
        RestingHrVsNormal => "Bpm",
        NutritionPredictors.CarbsDayBefore => "Grams",
        NutritionPredictors.KcalDayBefore => "Kcal",
        NutritionPredictors.ProteinWeek => "GramsPerKg",
        NightInsights.Alcohol => "Grams",
        NightInsights.Caffeine => "Milligrams",
        NightInsights.LastMeal => "Hours",
        NightInsights.Steps => "Steps",
        MovementPredictor.Key => "Minutes",
        "TrainingFatigue" => "Load",
        Temperature => "Degrees",
        _ when predictor.StartsWith("Sleep", StringComparison.Ordinal) => "Hours",
        _ => "Points",
    };

    private static double Median(IEnumerable<double> values)
    {
        var sorted = values.Order().ToArray();
        return sorted.Length % 2 == 1 ? sorted[sorted.Length / 2] : (sorted[sorted.Length / 2 - 1] + sorted[sorted.Length / 2]) / 2;
    }
}

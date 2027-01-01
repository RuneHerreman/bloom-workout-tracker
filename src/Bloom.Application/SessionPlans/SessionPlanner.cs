using Bloom.Application.Contracts;
using Bloom.Application.Programs;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Domain.WorkoutTemplates.ValueObjects;

namespace Bloom.Application.SessionPlans;

/// <summary>What one exercise's past says: its sets per session (newest first), the unit and the person's own reps factor.</summary>
/// <param name="Sessions">Working sets per session, newest first, each in the order done.</param>
/// <param name="OwnKg">For a bodyweight exercise: the body weight the last sets carried, else null.</param>
public sealed record ExercisePast(string Unit, IReadOnlyList<IReadOnlyList<StrengthSet>> Sessions, double? OwnKg, Calibration.Result Calibration,
    IReadOnlyList<double>? RecentWeights = null);

/// <summary>What changes the session as a whole: low readiness holds the weights, a break adds reps in reserve.</summary>
public sealed record SessionEasing(bool Low, IReadOnlyList<string> Reasons, int ExtraRir, int BreakDays)
{
    public static readonly SessionEasing None = new(false, [], 0, 0);
    public bool Eased => ExtraRir > 0;
}

/// <param name="Weights">False: weight suggestions are off, so the plan has the sets without weights.</param>
/// <param name="ChosenSteps">The weight step the person chose per exercise (#340).</param>
public sealed record PlanSettings(bool Weights, LoadStyle LoadStyle, int BackOffPercent, WarmUpSets WarmUps,
    IReadOnlyDictionary<Guid, double>? ChosenSteps = null);

/// <summary>
/// Works out a session from a template (#89, per set): this program week's sets, warm-ups, and a weight for every set
/// from the person's own estimated one rep max. Pure, so the rules are tested on their own; written up in
/// <c>.agents/docs/readiness.md</c>.
/// </summary>
public static class SessionPlanner
{
    /// <summary>"Recent" for the one rep max: the sessions of the last six weeks, else the last one with the exercise.</summary>
    public const int RecentDays = 42;
    /// <summary>
    /// How far up those sessions' estimates it sits: above three in four of them. The very best of a dozen noisy estimates is a
    /// lucky one (2 to 5% too heavy when simulated); the middle one is dragged down by light sessions nobody rated.
    /// </summary>
    public const double RecentShare = 0.75;
    /// <summary>From this many sessions a rise is followed, so someone who gets stronger every week isn't held back.</summary>
    public const int TrendSessions = 4;
    /// <summary>Same RIR on every set: after the first, the load drops this share for fatigue (Helms et al.'s pilot: 2% from set 1 to 2, none after).</summary>
    public const double FatigueDrop = 0.02;
    /// <summary>A drop set: this much lighter than the set before it, a common convention.</summary>
    public const double DropSetDrop = 0.2;
    /// <summary>A program's deload week keeps this share of the sets (as <c>DELOAD_SETS</c> in the app).</summary>
    public const double DeloadSets = 0.6;
    /// <summary>A break this long is worth easing back in after; from twice that, the session after it is eased too.</summary>
    public const int BreakDays = 14;

    public static double Step(string unit) => unit == "lbs" ? 5 : 2.5;
    public static double Bar(string unit) => unit == "lbs" ? 45 : 20;

    /// <summary>Sessions of an exercise the weight step is learned from: few, so a new gym shows within weeks.</summary>
    public const int StepSessions = 5;
    /// <summary>This share of the recent distinct weights has to be a multiple of a step: one odd log doesn't spoil it.</summary>
    public const double StepFit = 0.75;
    /// <summary>A back-off isn't forced a step lighter when one step is more than this share of the top set.</summary>
    public const double CoarseStep = 0.15;

    /// <summary>
    /// The largest common step most of the recently logged weights are a multiple of; null with fewer than two distinct
    /// weights or when none fits. Only common steps, so a gap like 0.5 kg is never learned.
    /// </summary>
    public static double? LearnStep(IReadOnlyList<double>? weights, string unit)
    {
        var distinct = (weights ?? []).Select(Math.Abs).Where(w => w > 0).Distinct().ToList();
        if (distinct.Count < 2) return null;
        double[] candidates = unit == "lbs" ? [10, 5, 2.5] : [5, 2.5, 2, 1.25];
        foreach (var step in candidates)
            if (distinct.Count(w => Math.Abs(w / step - Math.Round(w / step)) < 1e-6) >= StepFit * distinct.Count)
                return step;
        return null;
    }

    /// <summary>The automatic ramp: share of the first working set and reps. A coaching convention ending near 80%, the warm-up load with the best (if small) evidence.</summary>
    public static readonly IReadOnlyList<(double Share, int Reps)> Ramp = [(0.4, 5), (0.6, 3), (0.8, 2)];

    /// <summary>Lifts loaded on a barbell, by name: they get the automatic ramp from the empty bar.</summary>
    public static bool IsBarbell(string name)
    {
        var n = name.ToLowerInvariant();
        if (n.Contains("dumbbell") || n.Contains("cable") || n.Contains("machine") || n.Contains("smith") || n.Contains("kettlebell")
            || n.Contains("goblet") || n.Contains("hack") || n.Contains("split") || n.Contains("leg press") || n.Contains("band")
            || n.Contains("belt") || n.Contains("pendulum") || n.Contains("sissy") || n.Contains("single leg") || n.Contains("jump")
            || n.Contains("landmine") || n.Contains("bodyweight") || n.Contains("pistol") || n.Contains("v-squat") || n.Contains("v squat"))
            return false;
        return n.Contains("barbell") || n.Contains("bench press") || n.Contains("squat") || n.Contains("deadlift")
            || n.Contains("overhead press") || n.Contains("good morning") || n.Contains("hip thrust") || n.Contains("military press");
    }

    /// <summary>Which week of the program <paramref name="date"/> falls in (week 1: the calendar week it starts); null before or after it.</summary>
    public static ProgramWeekData? WeekOf(ProgramData program, DateOnly date, out int number)
    {
        number = 0;
        if (program.StartDate is not { } start || program.Weeks.Count == 0) return null;
        static DateOnly Monday(DateOnly d) => d.AddDays(-(((int)d.DayOfWeek + 6) % 7));
        var passed = (Monday(date).DayNumber - Monday(start).DayNumber) / 7 - program.Shifts.Where(s => s.From <= date).Sum(s => s.Weeks);
        if (date < Monday(start) || (!program.Repeats && passed >= program.Weeks.Count) || date > program.EndDate) return null;
        var index = passed % program.Weeks.Count;
        number = index + 1;
        return program.Weeks[index];
    }

    /// <summary>The working sets as the week wants them: sets added or taken off (never below one), reps moved and the week's RIR. Warm-ups stay.</summary>
    public static IReadOnlyList<PlannedSetData> ApplyWeek(IReadOnlyList<PlannedSetData> sets, ProgramWeekData? week)
    {
        var ordered = sets.OrderBy(s => s.Order).ToList();
        if (week is null || ordered.Count == 0 || ordered.Any(s => s.Type == ExerciseType.Cardio)) return ordered;
        if (week.Rir is null && week.RepsDelta == 0 && week.SetDelta == 0 && !week.Deload) return ordered;
        var warmUps = ordered.Where(s => s.Marker == SetMarker.WarmUp).ToList();
        var working = ordered.Where(s => s.Marker != SetMarker.WarmUp).ToList();
        if (working.Count == 0) return ordered;
        var count = Math.Max(1, (int)Math.Round((working.Count + week.SetDelta) * (week.Deload ? DeloadSets : 1), MidpointRounding.AwayFromZero));
        var adjusted = Enumerable.Range(0, count).Select(i =>
        {
            var set = working[Math.Min(i, working.Count - 1)];
            return set.Reps is { } reps ? set with { Reps = Math.Max(1, reps + week.RepsDelta), Rir = week.Rir ?? set.Rir } : set;
        });
        return [.. warmUps.Concat(adjusted).Select((s, i) => s with { Order = i + 1 })];
    }

    /// <summary>A day close to a hard run or ride keeps this share of its leg sets (as <c>LIGHTER_LEGS</c> in the app).</summary>
    public const double LighterLegSets = 2 / 3d;

    /// <summary>The program's day a template is done on at <paramref name="date"/>: moved there, its own weekday, else the first one it's on.</summary>
    public static ProgramDayData? DayOf(ProgramData program, Guid templateId, DateOnly date)
    {
        var days = program.Days.Where(d => d.TemplateId == templateId).ToList();
        var moved = program.Changes.FirstOrDefault(c => c.To == date && days.Any(d => d.Weekday == c.Date.DayOfWeek.ToString()));
        var weekday = (moved?.Date ?? date).DayOfWeek.ToString();
        return days.FirstOrDefault(d => d.Weekday == weekday) ?? days.FirstOrDefault();
    }

    /// <summary>
    /// A day's own changes on top of the week's: how far its cardio goes, and fewer sets for the legs.
    /// </summary>
    public static IReadOnlyList<PlannedSetData> ApplyDay(IReadOnlyList<PlannedSetData> sets, ProgramDayData? day, ProgramWeekData? week, bool legs)
    {
        if (day is null) return sets;
        if (sets.Count > 0 && sets.All(s => s.Type == ExerciseType.Cardio))
            return week?.Distances?.FirstOrDefault(d => d.Weekday == day.Weekday) is { } target ? WithDistance(sets, target.Km) : sets;
        if (!day.LighterLegs || !legs || sets.Any(s => s.Type == ExerciseType.Cardio)) return sets;
        var working = sets.Count(s => s.Marker != SetMarker.WarmUp);
        var keep = Math.Max(1, (int)Math.Round(working * LighterLegSets, MidpointRounding.AwayFromZero));
        return [.. sets.Where(s => s.Marker == SetMarker.WarmUp), .. sets.Where(s => s.Marker != SetMarker.WarmUp).Take(keep)];
    }

    /// <summary>
    /// Cardio as far as the week asks: one stretch goes further in the same pace; intervals get more or fewer repeats, as fast as they
    /// were, and a shorter warm-up in a light week. Intervals by time stay as they are. The app's <c>withDistance</c> does the same.
    /// </summary>
    private static IReadOnlyList<PlannedSetData> WithDistance(IReadOnlyList<PlannedSetData> sets, decimal km)
    {
        static TimeSpan? Longer(TimeSpan? time, decimal by) => time is { } t ? TimeSpan.FromSeconds(Math.Round(t.TotalSeconds * (double)by)) : null;
        static decimal Km(PlannedSetData s) => s.Distance is { } d ? d.Unit == PlannedDistanceUnit.Miles ? d.Value * 1.609344m : d.Value : 0;
        if (sets is [var only])
        {
            var planned = Km(only);
            return [only with
            {
                Distance = new PlannedDistanceData { Value = km, Unit = PlannedDistanceUnit.Km },
                Duration = planned > 0 ? Longer(only.Duration, km / planned) : null,
            }];
        }
        if (sets.Any(s => Km(s) <= 0)) return sets;
        var share = km / sets.Sum(Km);
        PlannedSetData Easy(PlannedSetData s)
        {
            if (share >= 1) return s;
            var value = Math.Max(0.1m, Math.Round(s.Distance!.Value * share, 1, MidpointRounding.AwayFromZero));
            return s with { Distance = s.Distance with { Value = value }, Duration = Longer(s.Duration, value / s.Distance.Value) };
        }
        // A repeat: the fast part and the recovery after it.
        var repeats = new List<List<PlannedSetData>>();
        foreach (var s in sets.Where(s => s.Marker is not (SetMarker.WarmUp or SetMarker.CoolDown)))
        {
            if (s.Marker == SetMarker.Recovery && repeats.Count > 0) repeats[^1].Add(s);
            else repeats.Add([s]);
        }
        if (repeats.Count == 0) return sets;
        var count = Math.Max(1, (int)Math.Round(repeats.Count * share, MidpointRounding.AwayFromZero));
        return [.. sets.Where(s => s.Marker == SetMarker.WarmUp).Select(Easy)
            .Concat(Enumerable.Range(0, count).SelectMany(i => repeats[Math.Min(i, repeats.Count - 1)]))
            .Concat(sets.Where(s => s.Marker == SetMarker.CoolDown).Select(Easy))
            .Select((s, i) => s with { Order = i + 1 })];
    }

    /// <summary>
    /// Whether this session comes after a break from lifting (a conservative coaching rule, as the app had it): after 14 days
    /// one rep more in reserve, after 28 two and the session after that one; exercises with three or more sets lose one.
    /// </summary>
    public static (int ExtraRir, int BreakDays) EaseBackIn(IEnumerable<DateOnly> liftingDays, DateOnly today)
    {
        var days = liftingDays.Where(d => d < today).Distinct().OrderDescending().ToList();
        if (days.Count == 0) return (0, 0);
        var gap = today.DayNumber - days[0].DayNumber;
        if (gap >= BreakDays) return (gap >= 2 * BreakDays ? 2 : 1, gap);
        var before = days.Count > 1 ? days[0].DayNumber - days[1].DayNumber : 0;
        return before >= 2 * BreakDays ? (1, before) : (0, 0);
    }

    /// <summary>
    /// The one rep max to plan with, and the best of the last session alone. Every recent session gives its best estimate, moved up
    /// to now by the rise they share (the median slope between them, never a fall); the plan takes <see cref="RecentShare"/> of the way up those.
    /// </summary>
    public static (double Recent, double Last) Maxes(ExercisePast past, DateOnly today)
    {
        double Best(IEnumerable<StrengthSet> sets) =>
            sets.Select(s => LoadMath.Estimate(s.Kg, s.Reps, s.Rir, past.Calibration.Factor) ?? 0).DefaultIfEmpty(0).Max();
        var last = past.Sessions.Count > 0 ? Best(past.Sessions[0]) : 0;
        var sessions = past.Sessions.Where(s => s.Count > 0 && today.DayNumber - s[0].Day.DayNumber <= RecentDays)
            .Select(s => (Day: s[0].Day.DayNumber, Max: Best(s))).Where(s => s.Max > 0).ToList();
        if (sessions.Count == 0) return (last, last);
        var newest = sessions.Max(s => s.Day);
        var slopes = sessions.Count < TrendSessions ? []
            : sessions.SelectMany(a => sessions.Where(b => b.Day > a.Day).Select(b => (b.Max - a.Max) / (b.Day - a.Day))).ToList();
        var rise = slopes.Count == 0 ? 0 : Math.Max(0, Quantile(slopes, 0.5));
        return (Quantile(sessions.Select(s => s.Max + rise * (newest - s.Day)), RecentShare), last);
    }

    /// <summary>The value <paramref name="share"/> of the way up, between two when it falls between them.</summary>
    private static double Quantile(IEnumerable<double> values, double share)
    {
        var sorted = values.Order().ToList();
        var at = share * (sorted.Count - 1);
        var below = (int)at;
        return below + 1 < sorted.Count ? sorted[below] + (at - below) * (sorted[below + 1] - sorted[below]) : sorted[below];
    }

    /// <summary>One exercise of the session: its sets with weights, warm-ups first.</summary>
    public static PlannedExercisePlan Exercise(
        TemplateExerciseData exercise, string name, IReadOnlyList<PlannedSetData> sets, ExercisePast? past, PlanSettings settings,
        SessionEasing easing, DateOnly today)
    {
        var style = exercise.LoadStyle ?? settings.LoadStyle;
        var backOff = exercise.BackOffPercent ?? settings.BackOffPercent;
        var ordered = sets.OrderBy(s => s.Order).ToList();
        if (ordered.Any(s => s.Type == ExerciseType.Cardio))
            return new PlannedExercisePlan(style, backOff, "kg", null, past?.Calibration ?? Calibration.None,
                [.. ordered.Select(s => new PlanSet(s.Marker, s.Type, s.Reps, s.Rir, null, s.Duration, s.Distance?.Value, s.Distance?.Unit.ToString(), s.Target))]);

        var templateWarmUps = settings.WarmUps == WarmUpSets.Off ? [] : ordered.Where(s => s.Marker == SetMarker.WarmUp).ToList();
        var working = ordered.Where(s => s.Marker != SetMarker.WarmUp).ToList();
        if (easing.Eased && working.Count >= 3) working.RemoveAt(working.Count - 1);

        var unit = past?.Unit ?? "kg";
        double? learned = settings.Weights ? LearnStep(past?.RecentWeights, unit) : null;
        // A step chosen in the other unit (2 kg, now logging in lb) isn't on this unit's list, so it's left alone.
        double? chosen = settings.Weights && settings.ChosenSteps?.TryGetValue(exercise.ExerciseId, out var picked) == true
            && ExerciseWeightSteps.For(unit).Contains(picked) ? picked : null;
        var step = chosen ?? learned ?? Step(unit);
        var own = past?.OwnKg;
        var factor = past?.Calibration.Factor ?? 1;
        var (recent, lastMax) = past is null ? (0d, 0d) : Maxes(past, today);
        var lastSets = past?.Sessions.FirstOrDefault() ?? [];
        string? missing = !settings.Weights ? null : past is null || recent <= 0 ? "NoHistory" : null;

        // Totals: what the set moves (body weight included on a bodyweight exercise); what's logged is the total minus the body.
        var totals = new List<double?>();
        var rirs = new List<int?>();
        double? top = null;
        for (var j = 0; j < working.Count; j++)
        {
            var set = working[j];
            var reps = set.Reps ?? 0;
            var lastRir = (j < lastSets.Count ? lastSets[j] : lastSets.FirstOrDefault())?.Rir;
            int? known = set.Marker == SetMarker.Failure ? 0 : set.Rir ?? lastRir;
            var rir = (known ?? 0) + (set.Marker == SetMarker.Failure ? 0 : easing.ExtraRir);
            rirs.Add(known is null && easing.ExtraRir == 0 ? null : rir);
            if (!settings.Weights || recent <= 0 || reps <= 0 || LoadMath.RepsToFailure(reps, known) > LoadMath.MaxReps)
            {
                if (settings.Weights && recent > 0 && reps > 0) missing ??= "TooManyReps";
                totals.Add(null);
                continue;
            }

            double total;
            if (set.Marker == SetMarker.DropSet && j > 0 && totals[j - 1] is { } before)
                total = before * (1 - DropSetDrop);
            else if (style == LoadStyle.TopSetBackOff && top is { } t)
            {
                total = backOff > 0 ? BackOff(t, t * (1 - backOff / 100d), own ?? 0, step) : t;
                // Lighter on purpose: the plan's RIR doesn't apply to a back-off set, so it names none.
                rirs[j] = null;
            }
            else
            {
                var max = style == LoadStyle.SameRir && top is not null ? recent * (1 - FatigueDrop) : recent;
                // Easing can ask for more reps to failure than the formulas go to: the lightest load they know then.
                total = LoadMath.WeightFor(max, reps, Math.Min(rir, LoadMath.MaxReps - reps), factor);
                if (easing.Low) total = Math.Max(Math.Min(total, Held(lastSets, lastMax, reps, rir, factor)), total - step);
            }
            top ??= total;
            totals.Add(total);
        }

        double? Logged(double? total)
        {
            if (total is not { } t) return null;
            var added = LoadMath.RoundDown(t - (own ?? 0), step);
            return own is null && added <= 0 ? null : added;
        }

        var planned = new List<PlanSet>();
        // Warm-ups: the template's own, ramped to the first working set; else on a barbell lift the automatic ramp from the bar.
        if (top is { } first && own is null)
        {
            if (templateWarmUps.Count > 0)
            {
                var shares = Shares(templateWarmUps.Count);
                planned.AddRange(templateWarmUps.Select((s, i) => new PlanSet(SetMarker.WarmUp, s.Type, s.Reps, null,
                    (decimal)(IsBarbell(name) ? Math.Max(Bar(unit), LoadMath.RoundNearest(first * shares[i], CleanStep(unit)))
                        : Math.Max(step, LoadMath.RoundNearest(first * shares[i], step))), null, null, null)));
            }
            else if (settings.WarmUps == WarmUpSets.Auto && IsBarbell(name))
                planned.AddRange(AutoRamp(first, unit));
        }
        else planned.AddRange(templateWarmUps.Select(s => new PlanSet(SetMarker.WarmUp, s.Type, s.Reps, null, null, null, null, null)));

        planned.AddRange(working.Select((s, j) => new PlanSet(s.Marker, s.Type, s.Reps, rirs[j], Logged(totals[j]) is { } w ? (decimal)w : null, null, null, null)));
        return new PlannedExercisePlan(style, backOff, unit, missing, past?.Calibration ?? Calibration.None, planned,
            settings.Weights ? step : null, learned, chosen);
    }

    /// <summary>
    /// A back-off in loadable steps, as a total: at least one step under the top set as it's loaded. When one step is a
    /// big share of the top set and the back-off asks for less than that, it stays at the top set instead. Rounding is
    /// on the added weight (<paramref name="own"/>: the body weight counted in), and never goes to nothing.
    /// </summary>
    private static double BackOff(double top, double wanted, double own, double step)
    {
        var loaded = LoadMath.RoundDown(top - own, step);
        if (step > CoarseStep * (loaded + own) && top - wanted < step) return loaded + own;
        var added = Math.Min(LoadMath.RoundDown(wanted - own, step), loaded - step);
        if (own == 0) added = Math.Max(added, step);
        return added + own;
    }

    /// <summary>The template's own warm-ups as shares of the first working set: 40% to 80%, evenly (one alone at 60%).</summary>
    public static double[] Shares(int count) => count == 1 ? [0.6]
        : [.. Enumerable.Range(0, count).Select(i => 0.4 + 0.4 * i / (count - 1))];

    /// <summary>
    /// Barbell warm-ups land on round numbers (20, 40, 60 kg), not 47.5: easy to load and to remember, and a warm-up
    /// doesn't need the precision of a working set.
    /// </summary>
    public static double CleanStep(string unit) => unit == "lbs" ? 20 : 10;

    /// <summary>
    /// The empty bar, then 40, 60 and 80% of the first working set on round numbers, leaving out steps closer than two
    /// round steps to the one before or closer than one to the set itself, and a single near 90% when the last step is
    /// still far below it (70 kg: 20, 40, 60; 80 kg: 20, 50, 70 × 1).
    /// </summary>
    public static IReadOnlyList<PlanSet> AutoRamp(double firstSet, string unit)
    {
        var clean = CleanStep(unit);
        var bar = Bar(unit);
        var ramp = new List<PlanSet>();
        if (firstSet < bar + clean) return ramp;
        ramp.Add(new PlanSet(SetMarker.WarmUp, ExerciseType.Strength, 10, null, (decimal)bar, null, null, null));
        var last = bar;
        foreach (var (share, reps) in Ramp)
        {
            var w = LoadMath.RoundNearest(firstSet * share, clean);
            if (w < last + 2 * clean || w > firstSet - clean) continue;
            ramp.Add(new PlanSet(SetMarker.WarmUp, ExerciseType.Strength, reps, null, (decimal)w, null, null, null));
            last = w;
        }
        // No jump of more than a quarter onto the first set (80 kg straight after 50 is a lot): one more single near 90%.
        var single = LoadMath.RoundNearest(firstSet * 0.9, clean);
        if (last < firstSet * 0.75 && single > last && single <= firstSet - clean)
            ramp.Add(new PlanSet(SetMarker.WarmUp, ExerciseType.Strength, 1, null, (decimal)single, null, null, null));
        return ramp;
    }

    /// <summary>Low readiness: what was lifted last time for at least these reps; with fewer reps, what last session's best set is worth.</summary>
    private static double Held(IReadOnlyList<StrengthSet> lastSets, double lastMax, int reps, int rir, double factor)
    {
        var lifted = lastSets.Where(s => s.Reps >= reps).Select(s => s.Kg).ToList();
        return lifted.Count > 0 ? lifted.Max() : LoadMath.WeightFor(lastMax, reps, rir, factor);
    }
}

/// <param name="Weight">What to log: on a bodyweight exercise the weight added (below 0: assistance); null when Bloom can't say.</param>
/// <param name="Target">A cardio set's pace or heart-rate zone; null = no target.</param>
public sealed record PlanSet(SetMarker? Marker, ExerciseType Type, int? Reps, int? Rir, decimal? Weight, TimeSpan? Duration, decimal? Distance, string? DistanceUnit,
    CardioTargetData? Target = null);

/// <param name="Missing">Why some sets have no weight: NoHistory (never logged) or TooManyReps (past the formulas); null when all do.</param>
public sealed record PlannedExercisePlan(LoadStyle LoadStyle, int BackOffPercent, string WeightUnit, string? Missing, Calibration.Result Calibration, IReadOnlyList<PlanSet> Sets,
    double? WeightStep = null, double? LearnedWeightStep = null, double? ChosenWeightStep = null);

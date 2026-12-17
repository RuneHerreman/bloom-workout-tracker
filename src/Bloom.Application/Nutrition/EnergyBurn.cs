using System.Text.RegularExpressions;
using Bloom.Application.Contracts;
using Bloom.Application.Routes;
using Bloom.Domain.Users;

namespace Bloom.Application.Nutrition;

public enum ActivityKind { Strength, Running, Walking, Hiking, Cycling, Swimming, Rowing, Elliptical, Other }

/// <summary>What the burn formulas need of the person on a day.</summary>
public readonly record struct BurnPerson(double WeightKg, int Age, Sex? Sex);

/// <summary>A workout's energy on top of resting.</summary>
/// <param name="Steps">Steps taken during its running and walking, which the step count also holds.</param>
/// <param name="Estimated">Some of it has no heart rate: type, duration and body weight were used.</param>
public readonly record struct WorkoutBurn(double Kcal, double Steps, bool Estimated);

public enum EnergyVerdict { Deficit, Maintenance, Surplus }

/// <summary>
/// What a day burns (#260): resting energy + digestion + activity. Pure maths, no I/O; cited on <c>/methods</c>.
/// <list type="number">
/// <item>Activity is the wearable's active calories when the day has them (they include the workouts). Otherwise the steps
/// (<see cref="Expenditure.KcalPerStepPerKg"/>) plus each logged workout, with a run's or walk's steps taken off the count.</item>
/// <item>A workout with heart rate uses Keytel et al. (2005), else METs from the Compendium of Physical Activities
/// (Ainsworth 2011). Both as energy on top of resting, which the day already counts.</item>
/// <item>Digestion is <see cref="DigestionShare"/> of what was eaten.</item>
/// </list>
/// </summary>
public static partial class EnergyBurn
{
    public const double DigestionShare = 0.1;
    /// <summary>An average daily balance further from zero than this is a deficit or a surplus.</summary>
    public const double VerdictKcal = 100;
    /// <summary>Fewer counted days in a week than this give no verdict.</summary>
    public const int MinVerdictDays = 4;
    /// <summary>Keytel's equation is for exercise; below this average heart rate the METs are used.</summary>
    public const int MinExerciseHeartRate = 90;
    public const double RunningStepsPerMinute = 160;
    public const double WalkingStepsPerMinute = 110;

    public static ActivityKind KindOf(string exercise) => BestEffortCatalogue.SportOf(exercise) switch
    {
        EffortSport.Running => ActivityKind.Running,
        EffortSport.Cycling => ActivityKind.Cycling,
        _ when Walk().IsMatch(exercise) => ActivityKind.Walking,
        _ when Hike().IsMatch(exercise) => ActivityKind.Hiking,
        _ when Swim().IsMatch(exercise) => ActivityKind.Swimming,
        _ when Row().IsMatch(exercise) => ActivityKind.Rowing,
        _ when exercise.Contains("elliptical", StringComparison.OrdinalIgnoreCase) => ActivityKind.Elliptical,
        _ => ActivityKind.Other,
    };

    public static double Met(ActivityKind kind) => kind switch
    {
        ActivityKind.Strength => 3.5,
        ActivityKind.Running => 9.8,
        ActivityKind.Walking => 3.5,
        ActivityKind.Hiking => 6.0,
        ActivityKind.Cycling => 7.5,
        ActivityKind.Swimming => 6.0,
        ActivityKind.Rowing => 7.0,
        ActivityKind.Elliptical => 5.0,
        _ => 6.0,
    };

    /// <summary>km/h, only to give a distance without a time a duration.</summary>
    private static double UsualSpeed(ActivityKind kind) => kind switch
    {
        ActivityKind.Running => 10,
        ActivityKind.Walking or ActivityKind.Hiking => 5,
        ActivityKind.Cycling => 20,
        ActivityKind.Swimming => 3,
        _ => 8,
    };

    /// <summary>
    /// kcal per minute above resting from heart rate (Keytel et al. 2005, the equations without VO2max). Without a sex
    /// the two are averaged.
    /// </summary>
    public static double HeartRateKcalPerMinute(double heartRate, BurnPerson p, double restingKcalPerDay)
    {
        var male = (-55.0969 + 0.6309 * heartRate + 0.1988 * p.WeightKg + 0.2017 * p.Age) / 4.184;
        var female = (-20.4022 + 0.4472 * heartRate - 0.1263 * p.WeightKg + 0.074 * p.Age) / 4.184;
        var gross = p.Sex switch { Sex.Male => male, Sex.Female => female, _ => (male + female) / 2 };
        return Math.Max(0, gross - restingKcalPerDay / 1440);
    }

    /// <summary>kcal above resting: 1 MET is about 1 kcal per kg per hour.</summary>
    private static double MetKcal(double met, double minutes, double weightKg) => (met - 1) * weightKg * minutes / 60;

    private static double StepsIn(ActivityKind kind, double minutes) => kind switch
    {
        ActivityKind.Running => minutes * RunningStepsPerMinute,
        ActivityKind.Walking or ActivityKind.Hiking => minutes * WalkingStepsPerMinute,
        _ => 0,
    };

    /// <summary>
    /// One workout. A device recording's time and heart rate cover all of it; otherwise each cardio exercise has its own
    /// (from its file, else the logged time) and strength sets count <paramref name="minutesPerSet"/> each.
    /// </summary>
    public static WorkoutBurn Workout(EnergyWorkoutData w, BurnPerson person, double restingKcalPerDay, double minutesPerSet)
    {
        var parts = w.Cardio.Select(c =>
        {
            var kind = KindOf(c.Exercise);
            var minutes = c.Seconds is > 0 and var s ? s / 60
                : c.DistanceM is > 0 and var d ? d / 1000 / UsualSpeed(kind) * 60
                : 0;
            return (Kind: kind, Minutes: minutes, c.AvgHeartRate);
        }).ToList();
        if (w.StrengthSets > 0) parts.Add((ActivityKind.Strength, w.StrengthSets * minutesPerSet, null));

        var logged = parts.Sum(p => p.Minutes);
        // A recording without heart rate says nothing more than a file with one.
        if (w.RecordedSeconds is > 0 and var recorded && (w.AvgHeartRate is not null || parts.All(p => p.AvgHeartRate is null)))
        {
            var total = recorded / 60.0;
            var share = logged > 0 ? total / logged : 0;
            var steps = parts.Sum(p => StepsIn(p.Kind, p.Minutes * share));
            if (w.AvgHeartRate is >= MinExerciseHeartRate and var hr)
                return new(HeartRateKcalPerMinute(hr, person, restingKcalPerDay) * total, steps, false);
            var met = logged > 0 ? parts.Sum(p => Met(p.Kind) * p.Minutes) / logged : Met(ActivityKind.Other);
            return new(MetKcal(met, total, person.WeightKg), steps, true);
        }

        double kcal = 0;
        var estimated = false;
        foreach (var (kind, minutes, heartRate) in parts)
        {
            if (heartRate is >= MinExerciseHeartRate and var hr)
                kcal += HeartRateKcalPerMinute(hr, person, restingKcalPerDay) * minutes;
            else
            {
                kcal += MetKcal(Met(kind), minutes, person.WeightKg);
                estimated = true;
            }
        }
        return new(kcal, parts.Sum(p => StepsIn(p.Kind, p.Minutes)), estimated);
    }

    /// <summary>The activity part of a day. A wearable's figure wins and already holds the workouts.</summary>
    public static (double Kcal, bool Estimated) Activity(
        double? wearableKcal, int? steps, IReadOnlyList<WorkoutBurn> workouts, double weightKg)
    {
        if (wearableKcal is { } measured) return (measured, false);
        var walked = Math.Max(0, (steps ?? 0) - workouts.Sum(w => w.Steps));
        return (walked * Expenditure.KcalPerStepPerKg * weightKg + workouts.Sum(w => w.Kcal), workouts.Any(w => w.Estimated));
    }

    /// <summary>
    /// The day's burn. Without an intake to take the digestion from, it is taken as if the day's burn was eaten.
    /// </summary>
    public static double Day(double restingKcal, double activityKcal, double? intakeKcal) => intakeKcal is { } eaten
        ? restingKcal + activityKcal + DigestionShare * eaten
        : (restingKcal + activityKcal) / (1 - DigestionShare);

    /// <summary>
    /// What to add to every day so that their average over the complete days matches the estimate from food and weight.
    /// </summary>
    public static double Offset(double estimateKcal, IReadOnlyCollection<double> burns) =>
        burns.Count == 0 ? 0 : estimateKcal - burns.Average();

    public static EnergyVerdict? Verdict(IReadOnlyCollection<double> balances) =>
        balances.Count < MinVerdictDays ? null : balances.Average() switch
        {
            < -VerdictKcal => EnergyVerdict.Deficit,
            > VerdictKcal => EnergyVerdict.Surplus,
            _ => EnergyVerdict.Maintenance,
        };

    [GeneratedRegex(@"\bwalk(ing)?\b", RegexOptions.IgnoreCase)]
    private static partial Regex Walk();

    [GeneratedRegex(@"\bhik(e|ing)\b", RegexOptions.IgnoreCase)]
    private static partial Regex Hike();

    [GeneratedRegex(@"\bswim(ming)?\b", RegexOptions.IgnoreCase)]
    private static partial Regex Swim();

    // Not a barbell or cable row, which are strength sets and never get here as cardio.
    [GeneratedRegex(@"\brow(ing|er)?\b", RegexOptions.IgnoreCase)]
    private static partial Regex Row();
}

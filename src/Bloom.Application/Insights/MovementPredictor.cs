using Bloom.Application.Contracts;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Health;

namespace Bloom.Application.Insights;

/// <summary>
/// How much someone moved outside training the day before (#394): that day's active minutes without the time logged as
/// cardio training. Lifting stays in, as a watch hardly counts it; the training fatigue the engine adjusts for covers it.
/// </summary>
internal static class MovementPredictor
{
    public const string Key = "MovementDayBefore";
    /// <summary>The effect is given per this many minutes more.</summary>
    public const double StepMinutes = 30;

    /// <param name="activity">Every source's days; only the preferred one with minutes counts.</param>
    /// <param name="training">The logged training sets of the same days.</param>
    public static Predictor? From(IEnumerable<DailyActivity> activity, IEnumerable<TrainingSetData> training)
    {
        var cardio = training.Where(s => s.Type == ExerciseType.Cardio).GroupBy(s => s.Day).ToDictionary(g => g.Key, g => g.ToList());
        var next = new Dictionary<DateOnly, double>();
        foreach (var day in HealthSourcePriority.PreferredPerDay(activity.Where(a => a.ActiveMinutes is not null)))
        {
            var sets = cardio.GetValueOrDefault(day.Date) ?? [];
            // Cardio without a time: how much of the day it was isn't known.
            if (sets.GroupBy(s => (s.WorkoutId, s.ExerciseId)).Any(e => e.All(s => s.Duration is null))) continue;
            next[day.Date.AddDays(1)] = Math.Max(0, day.ActiveMinutes!.Value - sets.Sum(s => s.Duration?.TotalMinutes ?? 0));
        }
        return next.Count < InsightEngine.MinDays || next.Values.Distinct().Count() < 2 ? null : new Predictor(Key, PredictorKind.Slope, next, StepMinutes);
    }
}

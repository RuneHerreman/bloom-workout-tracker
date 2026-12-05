using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Reviews;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Reviews;

/// <param name="Year">Calendar year (UTC days, like every period summary).</param>
public sealed record GetYearInReviewInput(int Year);

/// <param name="Sessions">Workouts in the year that included the exercise.</param>
/// <param name="Sets">Working sets of it (warm-ups excluded).</param>
public sealed record YearTopExercise(Guid ExerciseId, string Name, int Sessions, int Sets);

/// <param name="Days">Most consecutive days with a workout inside the year; 0 when there were none.</param>
public sealed record YearStreak(int Days, DateOnly? From, DateOnly? To);

/// <param name="Month">1 to 12.</param>
public sealed record YearBestMonth(int Month, int Sessions, decimal VolumeKg);

/// <summary>One day with at least one workout; the heatmap calendar draws every other day empty.</summary>
public sealed record YearActiveDay(DateOnly Date, int Sessions);

/// <param name="Weeks">Whole Monday-to-Sunday weeks inside the year.</param>
/// <param name="WeeksReached">Of those, the weeks with at least <paramref name="WeeklyActiveDays"/> workout days.</param>
public sealed record YearGoalWeeks(int WeeklyActiveDays, int Weeks, int WeeksReached);

/// <param name="Current">The year's totals from <see cref="GetPeriodSummary"/>: sessions, volume, cardio, health averages.</param>
/// <param name="Previous">The span of equal length right before the year (365 or 366 days), for "vs last year".</param>
/// <param name="TrainingMinutes">Time on the clock: the logged duration of all working sets (cardio and timed sets).</param>
/// <param name="SessionsByMonth">Twelve numbers, January first.</param>
/// <param name="Goal">The year as one period against the weekly goal; null when the user has no goal.</param>
/// <param name="GoalWeeks">How many weeks hit the weekly goal; null when the user has no goal.</param>
public sealed record GetYearInReviewOutput(
    int Year,
    PeriodMetrics Current,
    PeriodMetrics Previous,
    int TrainingMinutes,
    IReadOnlyList<YearTopExercise> TopExercises,
    IReadOnlyList<PeriodPr> Prs,
    YearStreak LongestStreak,
    YearBestMonth? BestMonth,
    IReadOnlyList<int> SessionsByMonth,
    IReadOnlyList<YearActiveDay> ActiveDays,
    GoalProgress? Goal,
    YearGoalWeeks? GoalWeeks
);

/// <summary>
/// The story of one calendar year. Totals, PRs, goal progress and health averages come from <see cref="GetPeriodSummary"/>
/// over 1 January to 31 December; this adds what only a year has: top exercises, longest streak, best month, goal weeks and
/// the per-day activity for the heatmap. Sections whose data Bloom doesn't hold yet (favourite route) are not part of it.
/// </summary>
public class GetYearInReview(
    ICurrentUser currentUser,
    ITrainingHistoryQuery trainingQuery,
    IUseCase<GetPeriodSummaryInput, GetPeriodSummaryOutput> periodSummary
) : IUseCase<GetYearInReviewInput, GetYearInReviewOutput>
{
    private const int TopExerciseCount = 5;
    private const decimal LbsToKg = 0.45359237m;

    public async Task<GetYearInReviewOutput> Execute(GetYearInReviewInput input, CancellationToken ct = default)
    {
        if (input.Year is < YearInReviewDelivery.MinYear or > YearInReviewDelivery.MaxYear)
            throw new BloomGeneralException($"A year in review exists for {YearInReviewDelivery.MinYear} to {YearInReviewDelivery.MaxYear}.");

        var first = new DateOnly(input.Year, 1, 1);
        var last = new DateOnly(input.Year, 12, 31);

        var summary = await periodSummary.Execute(new GetPeriodSummaryInput(first, last), ct);

        var history = await trainingQuery.Fetch(currentUser.UserId.Value, ToUtc(last.AddDays(1)), ct);
        var exercises = history.Exercises.ToDictionary(e => e.Id);
        var workouts = history.Workouts
            .Where(w => w.LoggedAt >= ToUtc(first) && w.LoggedAt < ToUtc(last.AddDays(1)))
            .ToList();

        var perDay = workouts
            .GroupBy(w => DateOnly.FromDateTime(w.LoggedAt))
            .OrderBy(g => g.Key)
            .Select(g => new YearActiveDay(g.Key, g.Count()))
            .ToList();

        return new GetYearInReviewOutput(
            input.Year,
            summary.Current,
            summary.Previous,
            TrainingMinutes(workouts),
            TopExercises(workouts, exercises),
            summary.Prs,
            LongestStreak(perDay.Select(d => d.Date).ToList()),
            BestMonth(workouts, out var byMonth),
            byMonth,
            perDay,
            summary.Goal,
            GoalWeeks(history.WeeklyActiveDaysGoal, first, last, perDay));
    }

    private static int TrainingMinutes(List<LoggedWorkoutData> workouts) =>
        (int)Math.Round(workouts
            .SelectMany(w => w.LoggedExercises)
            .SelectMany(e => e.Sets)
            .Where(s => s.Marker != SetMarker.WarmUp && s.Duration is not null)
            .Sum(s => s.Duration!.Value.TotalMinutes));

    private static IReadOnlyList<YearTopExercise> TopExercises(List<LoggedWorkoutData> workouts, Dictionary<Guid, ExerciseData> exercises) =>
        workouts
            .SelectMany(w => w.LoggedExercises.Select(e => (Workout: w.Id, Exercise: e)))
            .Where(x => exercises.ContainsKey(x.Exercise.ExerciseId))
            .GroupBy(x => x.Exercise.ExerciseId)
            .Select(g => new YearTopExercise(
                g.Key,
                exercises[g.Key].Name,
                g.Select(x => x.Workout).Distinct().Count(),
                g.Sum(x => x.Exercise.Sets.Count(s => s.Marker != SetMarker.WarmUp))))
            .OrderByDescending(x => x.Sessions).ThenByDescending(x => x.Sets).ThenBy(x => x.Name, StringComparer.OrdinalIgnoreCase)
            .Take(TopExerciseCount)
            .ToList();

    private static YearStreak LongestStreak(IReadOnlyList<DateOnly> activeDays)
    {
        var best = (Days: 0, From: (DateOnly?)null, To: (DateOnly?)null);
        var run = 0;
        for (var i = 0; i < activeDays.Count; i++)
        {
            run = i > 0 && activeDays[i].DayNumber - activeDays[i - 1].DayNumber == 1 ? run + 1 : 1;
            if (run > best.Days) best = (run, activeDays[i].AddDays(1 - run), activeDays[i]);
        }

        return new YearStreak(best.Days, best.From, best.To);
    }

    /// <summary>The month with the most sessions; a tie goes to the one with more volume, then the earlier one.</summary>
    private static YearBestMonth? BestMonth(List<LoggedWorkoutData> workouts, out IReadOnlyList<int> sessionsByMonth)
    {
        var counts = new int[12];
        var volume = new decimal[12];
        foreach (var w in workouts)
        {
            var m = w.LoggedAt.Month - 1;
            counts[m]++;
            volume[m] += w.LoggedExercises
                .SelectMany(e => e.Sets)
                .Where(s => s.Marker != SetMarker.WarmUp && s.Type != Domain.Exercises.Enums.ExerciseType.Cardio && s.Reps is > 0 && s.Weight is not null)
                .Sum(s => s.Reps!.Value * ToKg(s.Weight!));
        }

        sessionsByMonth = counts;
        if (workouts.Count == 0) return null;
        var best = Enumerable.Range(0, 12).OrderByDescending(m => counts[m]).ThenByDescending(m => volume[m]).ThenBy(m => m).First();
        return new YearBestMonth(best + 1, counts[best], decimal.Round(volume[best], 1));
    }

    private static YearGoalWeeks? GoalWeeks(int weekly, DateOnly first, DateOnly last, List<YearActiveDay> perDay)
    {
        if (weekly <= 0) return null;

        var active = perDay.Select(d => d.Date).ToHashSet();
        var monday = first.AddDays(-(((int)first.DayOfWeek + 6) % 7));
        if (monday < first) monday = monday.AddDays(7);

        int weeks = 0, reached = 0;
        for (; monday.AddDays(6) <= last; monday = monday.AddDays(7))
        {
            weeks++;
            if (Enumerable.Range(0, 7).Count(i => active.Contains(monday.AddDays(i))) >= weekly) reached++;
        }

        return new YearGoalWeeks(weekly, weeks, reached);
    }

    private static DateTime ToUtc(DateOnly date) => date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);

    private static decimal ToKg(WeightData weight) => weight.Unit == WeightUnit.Lbs ? weight.Value * LbsToKg : weight.Value;
}

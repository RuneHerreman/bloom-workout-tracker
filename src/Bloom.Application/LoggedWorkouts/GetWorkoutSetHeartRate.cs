using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.LoggedWorkouts;

public sealed record GetWorkoutSetHeartRateInput(Guid LoggedWorkoutId);

/// <param name="Second">Seconds after the recording started: where the set's effort peaked.</param>
/// <param name="PeakBpm">The highest reading within 20 seconds of the peak.</param>
/// <param name="AvgBpm">The average of the readings in that same 40-second window.</param>
public sealed record SetHeartRateData(int ExerciseOrder, int SetOrder, int Second, int? PeakBpm, int? AvgBpm);

/// <param name="Confirmed">The peaks are the ones the user confirmed; false: Bloom's guess from the trace (confirm it to keep it).</param>
public sealed record GetWorkoutSetHeartRateOutput(bool Confirmed, IReadOnlyList<SetHeartRateData> Sets);

/// <summary>
/// The heart rate per set of a workout with a recording, as the logbook shows it: a set's peak is the highest reading
/// around its confirmed peak (else around Bloom's guess, one effort peak per set in logged order).
/// </summary>
public class GetWorkoutSetHeartRate(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IUseCase<GetWorkoutHeartRateInput, GetWorkoutHeartRateOutput> heartRate
) : IUseCase<GetWorkoutSetHeartRateInput, GetWorkoutSetHeartRateOutput>
{
    private const int WindowS = 20;

    public async Task<GetWorkoutSetHeartRateOutput> Execute(GetWorkoutSetHeartRateInput input, CancellationToken ct = default)
    {
        var workout = await uow.Repo<ILoggedWorkoutRepository>().ById(new LoggedWorkoutId(input.LoggedWorkoutId));
        if (!workout.HasValue || workout.Value.UserId != currentUser.UserId)
            throw new LoggedWorkoutNotFoundException("That workout was not found.");
        if (workout.Value.Activity is null) return new GetWorkoutSetHeartRateOutput(false, []);

        var points = (await heartRate.Execute(new GetWorkoutHeartRateInput(input.LoggedWorkoutId), ct)).Points;
        var confirmed = workout.Value.Activity.Peaks.ToList();
        var peaks = confirmed.Count > 0 ? confirmed : SetHeartRatePeaks.Guess(Sets(workout.Value), points);

        var sets = peaks.OrderBy(p => p.ExerciseOrder).ThenBy(p => p.SetOrder).Select(p =>
        {
            var near = points.Where(x => Math.Abs(x.Second - p.Second) <= WindowS).ToList();
            return new SetHeartRateData(p.ExerciseOrder, p.SetOrder, p.Second,
                near.Count == 0 ? null : near.Max(x => x.Bpm), near.Count == 0 ? null : (int)Math.Round(near.Average(x => x.Bpm)));
        }).ToList();
        return new GetWorkoutSetHeartRateOutput(confirmed.Count > 0, sets);
    }

    private static IReadOnlyList<SetRef> Sets(LoggedWorkout workout) =>
        [.. workout.LoggedExercises.OrderBy(e => e.Order)
            .SelectMany(e => e.Sets.OrderBy(s => s.Order).Select(s => new SetRef(e.Order, s.Order, s.Marker)))];
}

/// <summary>A logged set as the peak guess sees it.</summary>
public readonly record struct SetRef(int ExerciseOrder, int SetOrder, SetMarker? Marker);

/// <summary>Finding the effort peaks of a heart-rate trace and assigning them to sets: the same rules as the logbook chart.</summary>
public static class SetHeartRatePeaks
{
    /// <summary>A peak must rise this much above the lowest point in the minute and a half before it.</summary>
    private const double MinRise = 6;
    /// <summary>Two peaks this close (seconds) are one effort.</summary>
    private const int MinGap = 45;
    private const int LookBack = 90;

    public static List<int> Detect(IReadOnlyList<WorkoutHeartRatePoint> points, int count)
    {
        if (count <= 0 || points.Count < 3) return [];
        // A light three-point smoothing, so one noisy reading isn't a peak.
        var v = points.Select((_, i) =>
        {
            var from = Math.Max(0, i - 1);
            var to = Math.Min(points.Count - 1, i + 1);
            return Enumerable.Range(from, to - from + 1).Average(j => points[j].Bpm);
        }).ToArray();
        var candidates = new List<(int Second, double Rise)>();
        for (var i = 0; i < points.Count; i++)
        {
            var second = points[i].Second;
            var beaten = false;
            for (var j = 0; j < points.Count && !beaten; j++)
                beaten = Math.Abs(points[j].Second - second) <= MinGap && (v[j] > v[i] || (v[j] == v[i] && j < i));
            if (beaten) continue;
            var before = Enumerable.Range(0, points.Count).Where(j => points[j].Second < second && points[j].Second >= second - LookBack).ToList();
            var low = before.Count > 0 ? before.Min(j => v[j]) : v[i];
            if (v[i] - low >= MinRise) candidates.Add((second, v[i] - low));
        }
        return [.. candidates.OrderByDescending(c => c.Rise).Take(count).Select(c => c.Second).Order()];
    }

    /// <summary>
    /// One peak per effort in logged order. A drop set carries on the set before it (one peak for both), a warm-up uses up
    /// a peak but gets none; with fewer peaks than efforts the warm-ups are dropped first.
    /// </summary>
    public static IReadOnlyList<SetHeartRatePeak> Guess(IReadOnlyList<SetRef> sets, IReadOnlyList<WorkoutHeartRatePoint> points)
    {
        var work = new List<(List<SetRef> Sets, bool WarmUp)>();
        foreach (var s in sets)
        {
            if (s.Marker == SetMarker.DropSet && work.Count > 0) work[^1].Sets.Add(s);
            else work.Add(([s], s.Marker == SetMarker.WarmUp));
        }
        var peaks = Detect(points, work.Count);
        while (peaks.Count < work.Count && work.Any(e => e.WarmUp)) work.RemoveAt(work.FindIndex(e => e.WarmUp));
        return [.. work.Take(peaks.Count).SelectMany((e, i) =>
            e.WarmUp ? [] : e.Sets.Select(s => new SetHeartRatePeak(s.ExerciseOrder, s.SetOrder, peaks[i])))];
    }
}

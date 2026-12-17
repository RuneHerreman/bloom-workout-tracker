using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.LoggedWorkouts;

public sealed record GetWorkoutHeartRateInput(Guid LoggedWorkoutId);

/// <param name="Second">Seconds after the recording started.</param>
public sealed record WorkoutHeartRatePoint(int Second, int Bpm);

/// <summary>Points is empty when the workout has no recording or no heart rate was stored for its window.</summary>
public sealed record GetWorkoutHeartRateOutput(DateTime? StartedAt, int Seconds, IReadOnlyList<WorkoutHeartRatePoint> Points, int? AvgBpm, int? MaxBpm);

/// <summary>
/// The heart rate during a workout's device recording: the recorded activity's own when the workout has its file,
/// otherwise the stored heart-rate samples of its window (one source, the preferred one). Averaged into short steps so a chart can draw it: at most <see cref="MaxPoints"/>.
/// </summary>
public class GetWorkoutHeartRate(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetWorkoutHeartRateInput, GetWorkoutHeartRateOutput>
{
    public const int MaxPoints = 600;

    public async Task<GetWorkoutHeartRateOutput> Execute(GetWorkoutHeartRateInput input, CancellationToken ct = default)
    {
        var workout = await uow.Repo<ILoggedWorkoutRepository>().ById(new LoggedWorkoutId(input.LoggedWorkoutId));
        if (!workout.HasValue || workout.Value.UserId != currentUser.UserId)
            throw new LoggedWorkoutNotFoundException("That workout was not found.");
        if (workout.Value.Activity is not { ElapsedSeconds: > 0 } rec) return new GetWorkoutHeartRateOutput(null, 0, [], null, null);

        var start = rec.StartedAtUtc;
        var seconds = rec.ElapsedSeconds;
        // The activity's own heart rate (a chest strap) counts before the watch's samples, gaps filled and all.
        var routes = await uow.Repo<IActivityRouteRepository>().AllOfWorkout(workout.Value.Id, ct);
        var own = routes.Select(r => FromRoute(r, start, seconds)).FirstOrDefault(s => s.Count > 0);
        if (own is not null) return Output(start, seconds, own);
        var repo = uow.Repo<IHeartRateDayRepository>();
        var days = new List<HeartRateDay>();
        for (var d = DateOnly.FromDateTime(start); d <= DateOnly.FromDateTime(rec.EndedAtUtc); d = d.AddDays(1))
            days.AddRange(await repo.OnDate(currentUser.UserId, d, ct));
        if (days.Count == 0) return new GetWorkoutHeartRateOutput(start, seconds, [], null, null);

        var source = days.MinBy(d => HealthSourcePriority.Rank(d.Source))!.Source;
        var samples = days
            .Where(d => d.Source == source)
            .SelectMany(d => d.Samples.OffsetsS.Zip(d.Samples.Bpm, (s, bpm) =>
                (Second: (d.Date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc).AddSeconds(s) - start).TotalSeconds, Bpm: bpm)))
            .Where(s => s.Second >= 0 && s.Second <= seconds)
            .ToList();
        return samples.Count == 0
            ? new GetWorkoutHeartRateOutput(start, seconds, [], null, null)
            : Output(start, seconds, samples);
    }

    private static List<(double Second, int Bpm)> FromRoute(ActivityRoute route, DateTime start, int seconds)
    {
        if (route is not { HeartRateSource: null, Stats.StartedAtUtc: { } trackStart, Streams: { Hr: { } hr, TimeS: { } time } }) return [];
        var offset = (trackStart - start).TotalSeconds;
        return [.. time.Zip(hr)
            .Where(p => p.First is not null && HeartRateQuality.IsReading(p.Second))
            .Select(p => (Second: offset + p.First!.Value, Bpm: p.Second!.Value))
            .Where(p => p.Second >= 0 && p.Second <= seconds)];
    }

    private static GetWorkoutHeartRateOutput Output(DateTime start, int seconds, List<(double Second, int Bpm)> samples)
    {
        var step = Math.Max(1, (int)Math.Ceiling(seconds / (double)MaxPoints));
        var points = samples
            .GroupBy(s => (int)(s.Second / step))
            .OrderBy(g => g.Key)
            .Select(g => new WorkoutHeartRatePoint(g.Key * step, (int)Math.Round(g.Average(s => s.Bpm))))
            .ToList();
        return new GetWorkoutHeartRateOutput(start, seconds, points, (int)Math.Round(samples.Average(s => s.Bpm)), samples.Max(s => s.Bpm));
    }
}

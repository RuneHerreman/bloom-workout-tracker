using Bloom.Domain.Shared;

namespace Bloom.Domain.LoggedWorkouts.ValueObjects;

/// <summary>
/// The activity a device recorded for a workout (merged from the inbox or logged from it): when it ran and what was
/// measured. The heart-rate trace itself is read from the heart-rate samples for this window, never copied.
/// </summary>
public record WorkoutActivity : ValueObject
{
    /// <summary>The source's name ("google-health", "strava").</summary>
    public string Source { get; init; } = string.Empty;
    public string ActivityId { get; init; } = string.Empty;
    public DateTime StartedAtUtc { get; init; }
    public int ElapsedSeconds { get; init; }
    public int? AvgHeartRate { get; init; }
    public int? Kcal { get; init; }
    /// <summary>
    /// The set peaks you confirmed, columnar: set i is exercise <see cref="PeakExerciseOrders"/>[i], set
    /// <see cref="PeakSetOrders"/>[i], at <see cref="PeakSeconds"/>[i]. Empty until confirmed.
    /// </summary>
    // A recording stored before peaks existed reads these back as null: they always come out as a list.
    public int[] PeakExerciseOrders { get => _peakExercises ?? []; init => _peakExercises = value; }
    public int[] PeakSetOrders { get => _peakSets ?? []; init => _peakSets = value; }
    public int[] PeakSeconds { get => _peakSeconds ?? []; init => _peakSeconds = value; }
    private readonly int[]? _peakExercises, _peakSets, _peakSeconds;
    /// <summary>The source was successfully asked for this recording's track, so it is never asked again (whether or not it had one).
    /// Null for recordings stored before, and while a fetch still has to succeed.</summary>
    public bool? TrackChecked { get; init; }

    public IEnumerable<SetHeartRatePeak> Peaks =>
        PeakSeconds.Select((s, i) => new SetHeartRatePeak(PeakExerciseOrders[i], PeakSetOrders[i], s));

    private WorkoutActivity() { }

    public static WorkoutActivity Create(string source, string activityId, DateTime startedAtUtc, int elapsedSeconds, int? avgHeartRate, int? kcal)
    {
        var a = new WorkoutActivity
        {
            Source = source.Trim(),
            ActivityId = activityId.Trim(),
            StartedAtUtc = DateTime.SpecifyKind(startedAtUtc, DateTimeKind.Utc),
            ElapsedSeconds = elapsedSeconds,
            AvgHeartRate = avgHeartRate,
            Kcal = kcal,
        };
        Asserts.EnsureNotEmpty(a.Source);
        Asserts.EnsureNotEmpty(a.ActivityId);
        Asserts.EnsureNotNegative(a.ElapsedSeconds);
        if (avgHeartRate is <= 0 or > 300) throw new ArgumentException("Average heart rate must be between 1 and 300.", nameof(avgHeartRate));
        if (kcal is < 0) throw new ArgumentException("Energy can't be negative.", nameof(kcal));
        return a;
    }

    public DateTime EndedAtUtc => StartedAtUtc.AddSeconds(ElapsedSeconds);

    public WorkoutActivity WithTrackChecked() => this with { TrackChecked = true };

    /// <summary>This recording taking over from <paramref name="previous"/>: confirmed set peaks move to the same moment
    /// in this one; those outside it are dropped. A heart rate or energy this one lacks is kept, it was measured after all.</summary>
    public WorkoutActivity TakingOver(WorkoutActivity previous)
    {
        var shift = (int)(previous.StartedAtUtc - StartedAtUtc).TotalSeconds;
        return (this with { AvgHeartRate = AvgHeartRate ?? previous.AvgHeartRate, Kcal = Kcal ?? previous.Kcal }).WithPeaks(previous.Peaks.Select(p => p with { Second = p.Second + shift }).Where(p => p.Second >= 0 && p.Second <= ElapsedSeconds));
    }

    /// <summary>The same recording with these set peaks (one per set at most, inside the recording).</summary>
    public WorkoutActivity WithPeaks(IEnumerable<SetHeartRatePeak> peaks)
    {
        var list = peaks.OrderBy(p => p.ExerciseOrder).ThenBy(p => p.SetOrder).ToList();
        if (list.Any(p => p.Second < 0 || p.Second > ElapsedSeconds))
            throw new ArgumentException("A set's peak must lie inside the recording.", nameof(peaks));
        if (list.Select(p => (p.ExerciseOrder, p.SetOrder)).Distinct().Count() != list.Count)
            throw new ArgumentException("A set has one peak.", nameof(peaks));
        return this with
        {
            PeakExerciseOrders = [.. list.Select(p => p.ExerciseOrder)],
            PeakSetOrders = [.. list.Select(p => p.SetOrder)],
            PeakSeconds = [.. list.Select(p => p.Second)],
        };
    }

    // Arrays compare by content, so an unchanged recording is equal to itself.
    public virtual bool Equals(WorkoutActivity? other) =>
        other is not null && Source == other.Source && ActivityId == other.ActivityId && StartedAtUtc == other.StartedAtUtc
        && ElapsedSeconds == other.ElapsedSeconds && AvgHeartRate == other.AvgHeartRate && Kcal == other.Kcal
        && PeakExerciseOrders.SequenceEqual(other.PeakExerciseOrders) && PeakSetOrders.SequenceEqual(other.PeakSetOrders)
        && PeakSeconds.SequenceEqual(other.PeakSeconds) && TrackChecked == other.TrackChecked;

    public override int GetHashCode() => HashCode.Combine(Source, ActivityId, StartedAtUtc, ElapsedSeconds);
}

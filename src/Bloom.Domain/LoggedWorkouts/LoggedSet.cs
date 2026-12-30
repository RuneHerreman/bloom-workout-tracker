using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;

namespace Bloom.Domain.LoggedWorkouts;

public readonly record struct LoggedSetId(Guid Value) : IEntityId;

public class LoggedSet : Entity<LoggedSetId>
{
    public ExerciseType Type { get; private set; }
    public int Order { get; private set; }
    public SetMarker? Marker { get; private set; }

    // Cardio fields (required when Type == Cardio)
    public Duration? Duration { get; private set; }
    public Distance? Distance { get; private set; }

    // Strength-like fields (required when Type == Strength or Plyometric)
    public Reps? Reps { get; private set; }
    public Weight? Weight { get; private set; }
    public RIR? Rir { get; private set; }

    private LoggedSet() { }

    private LoggedSet(LoggedSetId id, ExerciseType type, int order) : base(id)
    {
        Type = type;
        Order = order;
    }

    /// <summary>
    /// A cardio set records a duration, a distance, both, or neither: bouldering has
    /// no distance, an untimed run has no duration, and "went snowboarding" has
    /// neither. Zero or missing values are stored as absent.
    /// </summary>
    public static LoggedSet CreateCardio(int order, TimeSpan? duration, decimal? distance, DistanceUnit? unit, SetMarker? marker = null)
    {
        var set = new LoggedSet(EntityId.New<LoggedSetId>(), ExerciseType.Cardio, order)
        {
            Duration = duration is { } d && d > TimeSpan.Zero ? ValueObjects.Duration.Create(d) : null,
            Distance = distance is { } km && km > 0 ? ValueObjects.Distance.Create(km, unit ?? DistanceUnit.Km) : null,
            Marker = marker,

            Reps = null,
            Weight = null,
            Rir = null
        };

        set.ValidateState();
        return set;
    }

    /// <param name="bodyweight">The exercise moves body weight: the weight is added to it, or (below 0) assistance.</param>
    public static LoggedSet CreateStrength(int order, int reps, decimal weight, WeightUnit unit, int? rir, SetMarker? marker = null, bool bodyweight = false)
        => CreateStrengthLike(ExerciseType.Strength, order, reps, weight, unit, rir, marker, bodyweight);

    public static LoggedSet CreatePlyometric(int order, int reps, decimal weight, WeightUnit unit, int? rir, SetMarker? marker = null, bool bodyweight = false)
        => CreateStrengthLike(ExerciseType.Plyometric, order, reps, weight, unit, rir, marker, bodyweight);

    private static LoggedSet CreateStrengthLike(
        ExerciseType type,
        int order,
        int reps,
        decimal weight,
        WeightUnit unit,
        int? rir,
        SetMarker? marker,
        bool bodyweight)
    {
        if (type is not (ExerciseType.Strength or ExerciseType.Plyometric))
            throw new ArgumentOutOfRangeException(nameof(type), type, "Type must be Strength or Plyometric.");

        var set = new LoggedSet(EntityId.New<LoggedSetId>(), type, order)
        {
            Reps = ValueObjects.Reps.Create(reps),
            Weight = bodyweight ? ValueObjects.Weight.CreateOnTopOfBodyweight(weight, unit) : ValueObjects.Weight.Create(weight, unit),
            Rir = rir.HasValue ? ValueObjects.RIR.Create(rir.Value) : null,
            Marker = marker,

            Duration = null,
            Distance = null
        };

        set.ValidateState();
        return set;
    }

    /// <summary>
    /// Takes a GPS track's distance (km) in the set's own unit. Returns whether it changed; a set that isn't cardio, or
    /// already within 10 m of the track, is left alone.
    /// </summary>
    public bool TakeTrackDistance(decimal km)
    {
        if (Type != ExerciseType.Cardio || km <= 0) return false;
        var unit = Distance?.Unit ?? DistanceUnit.Km;
        var next = ValueObjects.Distance.Create(unit == DistanceUnit.Miles ? km / 1.609344m : km, unit);
        if (Distance is { } now && Math.Abs(now.Value - next.Value) < 0.01m) return false;
        Distance = next;
        return true;
    }

    /// <summary>The distance and time of a track, where the set has none of its own.</summary>
    internal void FillFromTrack(decimal km, TimeSpan time)
    {
        if (Distance is null) TakeTrackDistance(km);
        if (Duration is null && time > TimeSpan.Zero) Duration = ValueObjects.Duration.Create(time);
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotNegative(Order);

        switch (Type)
        {
            case ExerciseType.Cardio:
                // Duration and distance are both optional (see CreateCardio).
                Asserts.EnsureTrue(Reps is null);
                Asserts.EnsureTrue(Weight is null);
                Asserts.EnsureTrue(Rir is null);
                if (Marker is SetMarker.DropSet or SetMarker.Failure) throw new ArgumentException("Drop sets and failure are for strength sets.");
                break;

            case ExerciseType.Strength:
            case ExerciseType.Plyometric:
                Asserts.EnsureNotEmpty(Reps);
                Asserts.EnsureNotEmpty(Weight);

                Asserts.EnsureTrue(Duration is null);
                Asserts.EnsureTrue(Distance is null);
                if (Marker is SetMarker.Recovery or SetMarker.CoolDown) throw new ArgumentException("Recovery and cool-down are for cardio sets.");
                break;

            default:
                throw new ArgumentOutOfRangeException(nameof(Type), Type, "Unsupported ExerciseType for LoggedSet.");
        }
    }

}

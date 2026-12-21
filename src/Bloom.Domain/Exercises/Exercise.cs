using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Exercises.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Exercises;

public readonly record struct ExerciseId(Guid Value) : IEntityId;

public class Exercise : AggregateRoot<ExerciseId>
{
    public const decimal MinBodyweightShare = 0.01m;

    /// <summary>An exercise mainly works one muscle, or two (a row: mid back and lats).</summary>
    public const int MaxMainMuscles = 2;

    private readonly List<TargetMuscle> _targetMuscles = [];

    public ExerciseName Name { get; private set; } = null!; // set by EF or the factory
    public ExerciseDescription Description { get; private set; } = null!; // set by EF or the factory
    public ExerciseType Type { get; private set; }
    public UserId? OwnerUserId { get; private set; }

    /// <summary>
    /// The muscles the exercise uses, from <see cref="MuscleTree"/>: an area on its own
    /// ("Back") or muscles in it ("Lats"). The main ones come first, then the helpers.
    /// </summary>
    public IReadOnlyList<TargetMuscle> TargetMuscles => _targetMuscles.AsReadOnly();

    /// <summary>The one or two muscles the exercise mainly works (empty only when it lists none).</summary>
    public IReadOnlyList<string> MainMuscles => _targetMuscles.Where(m => m.IsMain).Select(m => m.Value).ToList();

    /// <summary>
    /// The share of your body weight a bodyweight exercise moves (1 for a pull-up); null for any other exercise.
    /// When set, a logged weight is what was added (above 0) or assisted (below 0).
    /// </summary>
    public decimal? BodyweightShare { get; private set; }

    /// <summary>Run, ride, swim and so on for a cardio exercise; null for any other, and for cardio like a sport.</summary>
    public CardioDiscipline? Discipline { get; private set; }

    public bool IsCustom => OwnerUserId is not null;

    private Exercise() { }

    private Exercise(
        ExerciseId id,
        ExerciseName name,
        ExerciseDescription description,
        ExerciseType type,
        UserId? ownerUserId
    ) : base(id)
    {
        Name = name;
        Description = description;
        Type = type;
        OwnerUserId = ownerUserId;
    }

    /// <summary>A catalog exercise: every muscle must come from the tree.</summary>
    public static Exercise Create(
        string name,
        string description,
        ExerciseType type,
        IEnumerable<string> muscleGroups,
        ExerciseId? id = null,
        decimal? bodyweightShare = null,
        IEnumerable<string>? mainMuscles = null,
        CardioDiscipline? discipline = null
    )
    {
        var muscles = muscleGroups.ToList();
        var unknown = muscles.Where(m => !MuscleTree.IsKnown(m)).ToList();
        if (unknown.Count > 0)
            throw new ArgumentException($"Unknown muscles for catalog exercise '{name}': {string.Join(", ", unknown)}");

        var exercise = new Exercise(
            id ?? EntityId.New<ExerciseId>(),
            ExerciseName.Create(name),
            ExerciseDescription.Create(description),
            type,
            ownerUserId: null
        );
        exercise.SetMuscles(muscles, mainMuscles);
        exercise.BodyweightShare = bodyweightShare;
        exercise.Discipline = discipline;

        exercise.ValidateState();

        return exercise;
    }

    /// <summary>A user's own exercise: names outside the tree are allowed and stand as their own area.</summary>
    public static Exercise CreateCustom(
        UserId ownerUserId,
        string name,
        string description,
        ExerciseType type,
        IEnumerable<string> muscleGroups,
        ExerciseId? id = null,
        decimal? bodyweightShare = null,
        IEnumerable<string>? mainMuscles = null,
        CardioDiscipline? discipline = null
    )
    {
        Asserts.EnsureNotEmpty(ownerUserId);

        var exercise = new Exercise(
            id ?? EntityId.New<ExerciseId>(),
            ExerciseName.Create(name),
            ExerciseDescription.Create(description),
            type,
            ownerUserId
        );
        exercise.SetMuscles(muscleGroups, mainMuscles);
        exercise.BodyweightShare = bodyweightShare;
        exercise.Discipline = discipline;

        exercise.ValidateState();

        return exercise;
    }

    public void Update(
        string name,
        string description,
        ExerciseType type,
        IEnumerable<string> muscleGroups,
        decimal? bodyweightShare = null,
        IEnumerable<string>? mainMuscles = null,
        CardioDiscipline? discipline = null
    )
    {
        Name = ExerciseName.Create(name);
        Description = ExerciseDescription.Create(description);
        Type = type;
        SetMuscles(muscleGroups, mainMuscles);
        BodyweightShare = bodyweightShare;
        Discipline = discipline;

        ValidateState();
    }

    /// <summary>Marks the exercise as a bodyweight one (null: not), with the share of body weight it moves.</summary>
    public void SetBodyweightShare(decimal? share)
    {
        BodyweightShare = share;
        ValidateState();
    }

    /// <summary>Sets what kind of cardio it is (null: none).</summary>
    public void SetDiscipline(CardioDiscipline? discipline)
    {
        Discipline = discipline;
        ValidateState();
    }

    /// <summary>
    /// Replaces the muscles, tidied by <see cref="MuscleTree.Normalize"/>, with the one or two of them it
    /// mainly works first. No main muscles given (null or empty): the first listed is main. A main muscle
    /// that isn't in the list, or more than <see cref="MaxMainMuscles"/>, is refused.
    /// </summary>
    public void SetMuscles(IEnumerable<string> muscles, IEnumerable<string>? mainMuscles = null)
    {
        var list = MuscleTree.Normalize(muscles);
        var main = (mainMuscles ?? [])
            .Where(m => !string.IsNullOrWhiteSpace(m))
            .Select(m => MuscleTree.Canonical(m)!)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var missing = main.Where(m => !list.Contains(m, StringComparer.OrdinalIgnoreCase)).ToList();
        if (missing.Count > 0)
            throw new ArgumentException($"A main muscle must be one of the exercise's muscles: {string.Join(", ", missing)}");
        if (main.Count > MaxMainMuscles)
            throw new ArgumentException($"An exercise mainly works one or two muscles, not {main.Count}.");
        if (main.Count == 0 && list.Count > 0) main = [list[0]];

        bool IsMain(string m) => main.Contains(m, StringComparer.OrdinalIgnoreCase);
        _targetMuscles.Clear();
        _targetMuscles.AddRange(list.Where(IsMain).Select(m => TargetMuscle.Create(m, isMain: true)));
        _targetMuscles.AddRange(list.Where(m => !IsMain(m)).Select(m => TargetMuscle.Create(m)));
    }

    /// <summary>True when the muscles already equal this list (after tidying), in order.</summary>
    public bool HasMuscles(IEnumerable<string> muscles) =>
        _targetMuscles.Select(m => m.Value).SequenceEqual(MuscleTree.Normalize(muscles));

    public override void ValidateState()
    {
        if (Discipline is { } d && (Type != ExerciseType.Cardio || !Enum.IsDefined(d)))
            throw new ArgumentException("Only a cardio exercise has a discipline.");
        if (BodyweightShare is not { } share) return;
        if (Type == ExerciseType.Cardio)
            throw new ArgumentException("A cardio exercise can't be a bodyweight exercise.");
        if (share is < MinBodyweightShare or > 1)
            throw new ArgumentException("A bodyweight exercise moves between 1% and 100% of your body weight.");
    }
}

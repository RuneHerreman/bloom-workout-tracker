using Bloom.Domain.Shared;
using Bloom.Domain.TrainingPrograms.ValueObjects;
using Bloom.Domain.Users;

namespace Bloom.Domain.TrainingPrograms;

public readonly record struct TrainingProgramId(Guid Value) : IEntityId;

/// <summary>
/// Templates on set weekdays for a number of weeks, with what each week changes (#156). One program runs at a time.
/// The templates themselves are never changed; a deleted one leaves its day empty.
/// </summary>
public class TrainingProgram : AggregateRoot<TrainingProgramId>
{
    public const int MaxWeeks = 16;
    public const int MaxNameLength = 100;

    public UserId UserId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    /// <summary>The weekdays with a workout; the rest are rest days.</summary>
    public IReadOnlyList<ProgramDay> Days => _days.AsReadOnly();
    /// <summary>One per week, so their number is the program's length.</summary>
    public IReadOnlyList<ProgramWeek> Weeks => _weeks.AsReadOnly();
    /// <summary>Workouts moved or skipped, each in its own week.</summary>
    public IReadOnlyList<ProgramChange> Changes => _changes.AsReadOnly();
    /// <summary>Null = not running.</summary>
    public DateOnly? StartDate { get; private set; }
    public bool Repeats { get; private set; }
    /// <summary>The race (from Cardio fuel) the program is aimed at; it ends on <see cref="EndDate"/> (#352).</summary>
    public Guid? RaceId { get; private set; }
    /// <summary>Race day: the last day of a program aimed at a race; null = it runs its weeks.</summary>
    public DateOnly? EndDate { get; private set; }
    public DateTime CreatedAt { get; private set; }

    private readonly List<ProgramDay> _days = [];
    private readonly List<ProgramWeek> _weeks = [];
    private readonly List<ProgramChange> _changes = [];

    private TrainingProgram() { }

    private TrainingProgram(TrainingProgramId id, UserId userId) : base(id)
    {
        UserId = userId;
        CreatedAt = DateTime.UtcNow;
    }

    public static TrainingProgram Create(UserId userId, string name, IEnumerable<ProgramDay> days, IEnumerable<ProgramWeek> weeks)
    {
        var program = new TrainingProgram(EntityId.New<TrainingProgramId>(), userId);
        program.Update(name, days, weeks);
        return program;
    }

    public void Update(string name, IEnumerable<ProgramDay> days, IEnumerable<ProgramWeek> weeks)
    {
        Name = name.Trim();
        var newDays = days.OrderBy(d => ((int)d.Weekday + 6) % 7).ToList();
        var newWeeks = weeks.ToList();
        if (newDays.Select(d => d.Weekday).Distinct().Count() != newDays.Count)
            throw new ArgumentException("A weekday holds one workout.");
        _days.Clear();
        _days.AddRange(newDays);
        _weeks.Clear();
        _weeks.AddRange(newWeeks);
        ValidateState();
    }

    public void Start(DateOnly date, bool repeats, Guid? raceId = null, DateOnly? raceDate = null)
    {
        if (raceId is not null && (raceDate is not { } race || race <= date)) throw new ArgumentException("Race day comes after the start.");
        RaceId = raceId;
        EndDate = raceDate;
        // Starting over forgets what was moved or skipped the last time.
        if (StartDate != date) _changes.Clear();
        StartDate = date;
        Repeats = repeats && raceId is null;
    }

    public void Stop()
    {
        StartDate = null;
        RaceId = null;
        EndDate = null;
    }

    /// <summary>
    /// Moves the workout planned on <paramref name="date"/> to another day of that week, or skips it
    /// (<paramref name="to"/> null). Moving it back onto its own day undoes either.
    /// </summary>
    public void Move(DateOnly date, DateOnly? to)
    {
        if (to is { } target && Monday(target) != Monday(date))
            throw new ArgumentException("A workout can only be moved within its week.");
        if (_days.All(d => d.Weekday != date.DayOfWeek))
            throw new ArgumentException("Nothing is planned on that day.");
        _changes.RemoveAll(c => c.Date == date);
        if (to != date) _changes.Add(ProgramChange.Create(date, to));
    }

    public override void ValidateState()
    {
        if (string.IsNullOrWhiteSpace(Name) || Name.Length > MaxNameLength)
            throw new ArgumentException($"A program needs a name of at most {MaxNameLength} characters.");
        if (_weeks.Count is < 1 or > MaxWeeks) throw new ArgumentException($"A program lasts 1 to {MaxWeeks} weeks.");
        CheckCardioGrowth();
    }

    /// <summary>A week may ask at most 10% more cardio than the last non-recovery week before it; the message offers the most it may be.</summary>
    private void CheckCardioGrowth()
    {
        decimal? previous = null;
        var previousWeek = 0;
        for (var i = 0; i < _weeks.Count; i++)
        {
            if (_weeks[i].CardioKm is not { } km) continue;
            if (previous is { } before && km > ProgramWeek.MaxNextKm(before))
                throw new ArgumentException($"Week {i + 1}: {km:0.#} km is more than 10% over week {previousWeek} ({before:0.#} km). The most is {ProgramWeek.MaxNextKm(before):0.#} km.");
            if (_weeks[i].Deload) continue;
            previous = km;
            previousWeek = i + 1;
        }
    }

    private static DateOnly Monday(DateOnly date) => date.AddDays(-(((int)date.DayOfWeek + 6) % 7));
}

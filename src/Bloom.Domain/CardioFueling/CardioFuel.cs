using Bloom.Domain.CardioFueling.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.CardioFueling;

public readonly record struct CardioFuelId(Guid Value) : IEntityId;

/// <summary>One per user (#341): the races to fuel for, what the stomach takes and how it went in training.</summary>
public class CardioFuel : AggregateRoot<CardioFuelId>
{
    public const int MinLimit = 30;
    public const int MaxLimit = 90;
    public const int DefaultLimit = 60;
    public const int MaxRaces = 100;
    /// <summary>Only the newest ones say something about the limit.</summary>
    public const int MaxIntakes = 200;

    public UserId UserId { get; private set; }
    public int LimitGramsPerHour { get; private set; } = DefaultLimit;
    /// <summary>Null = never changed.</summary>
    public DateTime? LimitSetAt { get; private set; }
    public IReadOnlyList<Race> Races => _races.AsReadOnly();
    public IReadOnlyList<FuelIntake> Intakes => _intakes.AsReadOnly();

    private readonly List<Race> _races = [];
    private readonly List<FuelIntake> _intakes = [];

    private CardioFuel() { }

    private CardioFuel(CardioFuelId id, UserId userId) : base(id) => UserId = userId;

    public static CardioFuel Create(UserId userId) => new(EntityId.New<CardioFuelId>(), userId);

    public void SetLimit(int gramsPerHour, DateTime at)
    {
        LimitGramsPerHour = gramsPerHour;
        LimitSetAt = at;
        ValidateState();
    }

    /// <summary>Adds a race, or replaces the one with the same id.</summary>
    public void SaveRace(Race race)
    {
        _races.RemoveAll(r => r.Id == race.Id);
        _races.Add(race);
        ValidateState();
    }

    public void DeleteRace(Guid id) => _races.RemoveAll(r => r.Id == id);

    /// <summary>One answer per workout; a new one replaces it.</summary>
    public void Log(FuelIntake intake)
    {
        _intakes.RemoveAll(i => i.WorkoutId == intake.WorkoutId);
        _intakes.Add(intake);
        if (_intakes.Count > MaxIntakes) _intakes.Remove(_intakes.MinBy(i => i.At)!);
    }

    public override void ValidateState()
    {
        if (LimitGramsPerHour is < MinLimit or > MaxLimit)
            throw new ArgumentException($"The limit is {MinLimit} to {MaxLimit} grams per hour.");
        if (_races.Count > MaxRaces) throw new ArgumentException($"At most {MaxRaces} races.");
    }
}

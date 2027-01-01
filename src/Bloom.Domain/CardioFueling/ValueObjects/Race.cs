using Bloom.Domain.Shared;

namespace Bloom.Domain.CardioFueling.ValueObjects;

/// <summary>A race to train and fuel for. <see cref="Minutes"/> is the time aimed for; the legs and transitions are for a triathlon only.</summary>
public record Race : ValueObject
{
    public const int MaxNameLength = 100;
    private const int MaxMinutes = 2880;

    public Guid Id { get; init; }
    public string Name { get; init; } = string.Empty;
    public DateOnly Date { get; init; }
    public TimeOnly StartTime { get; init; }
    public FuelSport Sport { get; init; }
    public decimal? DistanceKm { get; init; }
    public int Minutes { get; init; }
    public int? SwimMinutes { get; init; }
    public int? BikeMinutes { get; init; }
    public int? Transition1Minutes { get; init; }
    public int? Transition2Minutes { get; init; }
    public decimal? SwimKm { get; init; }
    public decimal? BikeKm { get; init; }
    public decimal? RunKm { get; init; }
    /// <summary>Null on a race from before it was asked: all out.</summary>
    public RaceEffort? Effort { get; init; }
    public RaceCourse? Course { get; init; }
    /// <summary>Null = not raced yet, or not said.</summary>
    public RaceResult? Result { get; init; }

    private Race() { }

    public static Race Create(
        Guid id, string name, DateOnly date, TimeOnly startTime, FuelSport sport,
        decimal? distanceKm, int minutes, int? swimMinutes, int? bikeMinutes,
        int? transition1Minutes = null, int? transition2Minutes = null, decimal? swimKm = null, decimal? bikeKm = null, decimal? runKm = null,
        RaceEffort effort = RaceEffort.AllOut, RaceCourse? course = null, RaceResult? result = null)
    {
        var tri = sport == FuelSport.Triathlon;
        var race = new Race
        {
            Id = id,
            Name = name.Trim(),
            Date = date,
            StartTime = startTime,
            Sport = sport,
            DistanceKm = distanceKm,
            Minutes = minutes,
            SwimMinutes = tri ? swimMinutes : null,
            BikeMinutes = tri ? bikeMinutes : null,
            Transition1Minutes = tri ? transition1Minutes : null,
            Transition2Minutes = tri ? transition2Minutes : null,
            SwimKm = tri ? swimKm : null,
            BikeKm = tri ? bikeKm : null,
            RunKm = tri ? runKm : null,
            Effort = effort,
            Course = course,
            Result = result,
        };
        race.Validate();
        return race;
    }

    private void Validate()
    {
        if (Id == Guid.Empty) throw new ArgumentException("A race needs an id.");
        if (Name.Length is 0 or > MaxNameLength) throw new ArgumentException($"A race needs a name of at most {MaxNameLength} characters.");
        if (!Enum.IsDefined(Sport)) throw new ArgumentException("Unknown sport.");
        if (DistanceKm is <= 0 or > 2000) throw new ArgumentException("The distance must be between 0 and 2000 km.");
        if (Minutes is < 1 or > MaxMinutes) throw new ArgumentException("The expected time must be between 1 minute and 48 hours.");
        if (Sport == FuelSport.Triathlon && (SwimMinutes is not >= 0 || BikeMinutes is not >= 0 || SwimMinutes + BikeMinutes + (Transition1Minutes ?? 0) + (Transition2Minutes ?? 0) >= Minutes))
            throw new ArgumentException("A triathlon needs a time for each leg.");
        if (Transition1Minutes is < 0 || Transition2Minutes is < 0) throw new ArgumentException("A transition can't take less than nothing.");
        decimal?[] legs = [SwimKm, BikeKm, RunKm];
        if (legs.Any(km => km is <= 0 or > 2000)) throw new ArgumentException("The distance must be between 0 and 2000 km.");
        if (Effort is { } effort && !Enum.IsDefined(effort)) throw new ArgumentException("Unknown effort.");
    }
}

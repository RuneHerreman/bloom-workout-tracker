using Bloom.Domain.CardioFueling;
using Bloom.Domain.CardioFueling.ValueObjects;

namespace Bloom.Application.CardioFueling;

/// <param name="LengthM">How long the run is.</param>
/// <param name="HeightsM">The height at evenly spread points, first to last.</param>
public sealed record RaceCourseData(int LengthM, IReadOnlyList<int> HeightsM);

/// <param name="Feel">1 (bad) to 5 (great).</param>
/// <param name="WorkoutId">The logged workout it is.</param>
public sealed record RaceResultData(
    int Seconds, int? SwimSeconds = null, int? Transition1Seconds = null, int? BikeSeconds = null, int? Transition2Seconds = null,
    int? RunSeconds = null, int? Feel = null, Guid? WorkoutId = null);

/// <param name="Minutes">The time aimed for, legs and transitions included.</param>
/// <param name="Effort">AllOut, Steady or ForFun.</param>
/// <param name="Course">The hills of the run.</param>
public sealed record RaceData(
    Guid Id, string Name, DateOnly Date, TimeOnly StartTime, string Sport,
    decimal? DistanceKm, int Minutes, int? SwimMinutes, int? BikeMinutes, int? Transition1Minutes, int? Transition2Minutes,
    decimal? SwimKm, decimal? BikeKm, decimal? RunKm, string Effort, RaceCourseData? Course, RaceResultData? Result);

public sealed record FuelIntakeData(Guid WorkoutId, DateTime At, int Minutes, int Grams, string Stomach);

public sealed record CardioFuelData(
    int LimitGramsPerHour, DateTime? LimitSetAt, IReadOnlyList<RaceData> Races, IReadOnlyList<FuelIntakeData> Intakes);

internal static class CardioFuelMapping
{
    /// <summary>Null = nothing saved yet: the defaults.</summary>
    public static CardioFuelData ToData(this CardioFuel? fuel) => fuel is null
        ? new CardioFuelData(CardioFuel.DefaultLimit, null, [], [])
        : new CardioFuelData(
            fuel.LimitGramsPerHour,
            fuel.LimitSetAt,
            [.. fuel.Races.OrderBy(r => r.Date).ThenBy(r => r.StartTime).Select(r => new RaceData(
                r.Id, r.Name, r.Date, r.StartTime, r.Sport.ToString(), r.DistanceKm, r.Minutes, r.SwimMinutes, r.BikeMinutes, r.Transition1Minutes, r.Transition2Minutes,
                r.SwimKm, r.BikeKm, r.RunKm, (r.Effort ?? RaceEffort.AllOut).ToString(),
                r.Course is { } c ? new RaceCourseData(c.LengthM, c.HeightsM) : null,
                r.Result is { } s ? new RaceResultData(s.Seconds, s.SwimSeconds, s.Transition1Seconds, s.BikeSeconds, s.Transition2Seconds, s.RunSeconds, s.Feel, s.WorkoutId) : null))],
            [.. fuel.Intakes.OrderByDescending(i => i.At).Select(i => new FuelIntakeData(
                i.WorkoutId, i.At, i.Minutes, i.Grams, i.Stomach.ToString()))]);

    public static T Parse<T>(string name) where T : struct, Enum =>
        Enum.TryParse<T>(name, out var value) ? value : throw new ArgumentException($"Unknown value: {name}");
}

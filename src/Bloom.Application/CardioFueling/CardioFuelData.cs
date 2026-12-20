using Bloom.Domain.CardioFueling;
using Bloom.Domain.CardioFueling.ValueObjects;

namespace Bloom.Application.CardioFueling;

public sealed record RaceData(
    Guid Id, string Name, DateOnly Date, TimeOnly StartTime, string Sport,
    decimal? DistanceKm, int Minutes, int? SwimMinutes, int? BikeMinutes);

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
                r.Id, r.Name, r.Date, r.StartTime, r.Sport.ToString(), r.DistanceKm, r.Minutes, r.SwimMinutes, r.BikeMinutes))],
            [.. fuel.Intakes.OrderByDescending(i => i.At).Select(i => new FuelIntakeData(
                i.WorkoutId, i.At, i.Minutes, i.Grams, i.Stomach.ToString()))]);

    public static T Parse<T>(string name) where T : struct, Enum =>
        Enum.TryParse<T>(name, out var value) ? value : throw new ArgumentException($"Unknown value: {name}");
}

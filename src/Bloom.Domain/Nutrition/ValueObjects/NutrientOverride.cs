using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>
/// Your own target for one nutrient, in place of the reference value: a goal (<see cref="Min"/>, aim for at least), a
/// limit (<see cref="Max"/>, stay under), both, or <see cref="Off"/> (no target shown at all). Energy and the macros
/// aren't here: they're the calorie and macro targets themselves.
/// </summary>
public record NutrientOverride : ValueObject
{
    public const decimal MaxAmount = 1_000_000m;

    public string Key { get; init; } = string.Empty;
    public decimal? Min { get; init; }
    public decimal? Max { get; init; }
    public bool Off { get; init; }

    private NutrientOverride() { }

    public static bool CanOverride(string key) =>
        NutrientCatalog.Find(key) is not null && key is not (NutrientCatalog.Energy or NutrientCatalog.Protein or NutrientCatalog.Carbs or NutrientCatalog.Fat);

    public static NutrientOverride Create(string key, decimal? min, decimal? max, bool off)
    {
        if (!CanOverride(key))
            throw new ArgumentException($"'{key}' has no nutrient target to change.");
        if (off) return new NutrientOverride { Key = key, Off = true };
        if (min is null && max is null)
            throw new ArgumentException($"A target for '{key}' needs a goal, a limit or off.");
        if (min is < 0 or > MaxAmount || max is <= 0 or > MaxAmount)
            throw new ArgumentException($"The target for '{key}' is out of range.");
        if (min is { } lo && max is { } hi && lo > hi)
            throw new ArgumentException($"The goal for '{key}' is above its limit.");
        return new NutrientOverride { Key = key, Min = Round(min), Max = Round(max) };
    }

    private static decimal? Round(decimal? v) => v is { } d ? Math.Round(d, 3, MidpointRounding.AwayFromZero) : null;
}

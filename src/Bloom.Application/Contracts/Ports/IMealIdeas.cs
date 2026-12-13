using Bloom.Application.Nutrition;

namespace Bloom.Application.Contracts.Ports;

public enum MealOccasion
{
    Breakfast,
    Lunch,
    Dinner,
    Snack,
}

/// <param name="ExternalId">The generic food's id, e.g. "usda:2705384".</param>
public sealed record MealIdeaFood(string ExternalId, string Name, NutrientsData Per100G, decimal Grams);

/// <summary>A combination many people eat at this occasion, from public eating data (#183).</summary>
/// <param name="Count">How many occasions in the data had it.</param>
public sealed record MealIdea(MealOccasion Occasion, IReadOnlyList<MealIdeaFood> Foods, int Count);

public interface IMealIdeas
{
    /// <summary>The most common ideas for an occasion; empty when the importer never ran.</summary>
    Task<IReadOnlyList<MealIdea>> For(MealOccasion occasion, CancellationToken ct = default);
}

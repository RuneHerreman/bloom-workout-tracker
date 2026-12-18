using Bloom.Application.Contracts.Ports;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>The adapter of <see cref="IFoodWords"/>: <see cref="EuropeanFoodWords"/>' table read both ways.</summary>
public sealed class FoodWords : IFoodWords
{
    public IReadOnlyList<string> Variants(string text, string? language) => EuropeanFoodWords.Variants(text, language);
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

public sealed record ListNutrientsInput;

/// <summary>One nutrient as the app shows it: unit "kcal", "g", "mg" or "µg"; parent for the breakdown tree.</summary>
public sealed record NutrientData(string Key, string Name, string Unit, string Group, string? Parent, bool Core);

public sealed record ListNutrientsOutput(IReadOnlyList<NutrientData> Nutrients);

/// <summary>
/// Every nutrient Bloom logs, in display order, so the forms and breakdowns are drawn from one list and a nutrient added
/// on the server shows without a frontend change.
/// </summary>
public class ListNutrients : IUseCase<ListNutrientsInput, ListNutrientsOutput>
{
    private static readonly ListNutrientsOutput Catalog = new(NutrientCatalog.All
        .Select(n => new NutrientData(n.Key, n.Name, Unit(n.Unit), n.Group.ToString(), n.Parent, n.IsCore))
        .ToList());

    public Task<ListNutrientsOutput> Execute(ListNutrientsInput input, CancellationToken ct = default) => Task.FromResult(Catalog);

    private static string Unit(NutrientUnit unit) => unit switch
    {
        NutrientUnit.Kcal => "kcal",
        NutrientUnit.G => "g",
        NutrientUnit.Mg => "mg",
        _ => "µg",
    };
}

using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>
/// An amount of one of the user's foods in a recipe, with that food's values per 100 g as last seen, so the recipe
/// still adds up if the food is deleted later.
/// </summary>
public record RecipeIngredient : ValueObject
{
    public const decimal MaxGrams = 10_000m;

    public FoodId FoodId { get; init; }
    public string Name { get; init; } = string.Empty;
    public decimal Grams { get; init; }
    public Nutrients Per100G { get; init; } = Nutrients.Zero;
    /// <summary>The portion it was entered in ("slice" × 2), to show it that way again; null = grams.</summary>
    public string? ServingName { get; init; }
    public decimal? ServingCount { get; init; }

    public Nutrients Total => Per100G.Scale(Grams / 100m);

    private RecipeIngredient() { }

    public static RecipeIngredient Create(Food food, decimal grams, string? servingName = null, decimal? servingCount = null)
    {
        var i = new RecipeIngredient
        {
            FoodId = food.Id,
            Name = food.Name,
            Grams = Math.Round(grams, 1, MidpointRounding.AwayFromZero),
            Per100G = food.Per100G with { }, // its own copy: EF tracks owned values by instance
            ServingName = servingCount is > 0 ? servingName : null,
            ServingCount = string.IsNullOrWhiteSpace(servingName) || servingCount is not > 0 ? null : servingCount,
        };
        i.Validate();
        return i;
    }

    /// <summary>The same amount with the food's current name and values.</summary>
    public RecipeIngredient With(Food food) => this with { Name = food.Name, Per100G = food.Per100G with { } };

    /// <summary>Another amount of the same ingredient, for one whose food is no longer in the list.</summary>
    public RecipeIngredient Of(decimal grams, string? servingName, decimal? servingCount)
    {
        var i = this with
        {
            Grams = Math.Round(grams, 1, MidpointRounding.AwayFromZero),
            Per100G = Per100G with { },
            ServingName = servingCount is > 0 ? servingName : null,
            ServingCount = string.IsNullOrWhiteSpace(servingName) || servingCount is not > 0 ? null : servingCount,
        };
        i.Validate();
        return i;
    }

    private void Validate()
    {
        Asserts.EnsureNotEmpty(Name);
        Asserts.EnsureGreaterThan(Grams, 0m);
        Asserts.EnsureLessThan(Grams, MaxGrams + 0.1m);
    }
}

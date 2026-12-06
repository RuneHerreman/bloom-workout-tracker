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

    public Nutrients Total => Per100G.Scale(Grams / 100m);

    private RecipeIngredient() { }

    public static RecipeIngredient Create(Food food, decimal grams)
    {
        var i = new RecipeIngredient
        {
            FoodId = food.Id,
            Name = food.Name,
            Grams = Math.Round(grams, 1, MidpointRounding.AwayFromZero),
            Per100G = food.Per100G with { }, // its own copy: EF tracks owned values by instance
        };
        i.Validate();
        return i;
    }

    /// <summary>The same amount with the food's current name and values.</summary>
    public RecipeIngredient With(Food food) => this with { Name = food.Name, Per100G = food.Per100G with { } };

    private void Validate()
    {
        Asserts.EnsureNotEmpty(Name);
        Asserts.EnsureGreaterThan(Grams, 0m);
        Asserts.EnsureLessThan(Grams, MaxGrams + 0.1m);
    }
}

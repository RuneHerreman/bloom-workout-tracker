using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct FoodId(Guid Value) : IEntityId;

public enum FoodSource
{
    Manual,
    OpenFoodFacts,
    Import,
    /// <summary>Made of other foods; its values per 100 g come from the ingredients.</summary>
    Recipe,
    /// <summary>A whole food from a curated dataset (USDA FoodData Central); ExternalId holds the dataset's code.</summary>
    Generic
}

/// <summary>
/// A food in someone's own list: what it is, its nutrients per 100 g and the portions it comes in.
/// Logging copies these values into the entry, so changing or deleting a food never rewrites a past day.
/// A recipe is a food made of ingredients: its values per 100 g are worked out from them and its total weight.
/// </summary>
public class Food : AggregateRoot<FoodId>
{
    public const int MaxNameLength = 120;
    /// <summary>The one "Water" every kind of drinking water is logged as (a generic food; its copy is how an entry knows it is water).</summary>
    public const string DrinkingWaterId = "bloom:1";
    public const int MaxBrandLength = 80;
    public const int MaxServings = 10;
    public const int MaxIngredients = 50;
    public const int MaxRecipeServings = 100;
    public const int MaxDescriptionLength = 1000;
    public const int MaxSteps = 30;
    public const int MaxStepLength = 500;
    public const string RecipeServingName = "serving";
    /// <summary>An icon is one emoji (a few code units for flags and joined sequences).</summary>
    public const int MaxIconLength = 16;
    /// <summary>A product can have several barcodes (multipacks, a new label).</summary>
    public const int MaxBarcodes = 10;

    private List<ServingSize> _servings = [];
    private List<RecipeIngredient> _ingredients = [];
    private List<Barcode> _barcodes = [];
    private List<string> _steps = [];

    public UserId UserId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string? Brand { get; private set; }
    public Nutrients Per100G { get; private set; } = Nutrients.Zero;
    public IReadOnlyList<ServingSize> Servings => _servings.AsReadOnly();
    /// <summary>The barcodes that find this food when scanned, before any food database is asked.</summary>
    public IReadOnlyList<Barcode> Barcodes => _barcodes.AsReadOnly();
    public FoodSource Source { get; private set; }
    /// <summary>This is <see cref="DrinkingWaterId"/>: logging it adds to the day's water.</summary>
    public bool IsDrinkingWater => Source == FoodSource.Generic && ExternalId == DrinkingWaterId;
    /// <summary>The food's id where it came from (a barcode for Open Food Facts), so a second import reuses this copy.</summary>
    public string? ExternalId { get; private set; }
    public IReadOnlyList<RecipeIngredient> Ingredients => _ingredients.AsReadOnly();
    /// <summary>A recipe's weight once made (cooked); null = the ingredients' weight together.</summary>
    public decimal? CookedGrams { get; private set; }
    /// <summary>How many servings a recipe makes; adds a "serving" portion of the total weight divided by this.</summary>
    public int? RecipeServings { get; private set; }
    /// <summary>The picture you chose for it (an emoji); null = guessed from the name when shown.</summary>
    public string? Icon { get; private set; }
    /// <summary>A recipe's own words about itself; null = none.</summary>
    public string? Description { get; private set; }
    /// <summary>How to make a recipe, in order.</summary>
    public IReadOnlyList<string> Steps => _steps.AsReadOnly();
    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }

    private Food() { }

    private Food(FoodId id, UserId userId, FoodSource source, string? externalId) : base(id)
    {
        UserId = userId;
        Source = source;
        ExternalId = string.IsNullOrWhiteSpace(externalId) ? null : externalId.Trim();
        CreatedAt = DateTime.UtcNow;
    }

    public static Food Create(
        UserId userId, string name, string? brand, Nutrients per100G, IEnumerable<ServingSize>? servings = null,
        FoodSource source = FoodSource.Manual, string? externalId = null)
    {
        var food = new Food(EntityId.New<FoodId>(), userId, source, externalId);
        food.Apply(name, brand, per100G, servings);
        return food;
    }

    public bool IsRecipe => Source == FoodSource.Recipe;

    /// <summary>The weight the recipe's values per 100 g are spread over.</summary>
    public decimal RecipeGrams => CookedGrams ?? _ingredients.Sum(i => i.Grams);

    public static Food CreateRecipe(
        UserId userId, string name, IEnumerable<RecipeIngredient> ingredients, decimal? cookedGrams, int? servings)
    {
        var food = new Food(EntityId.New<FoodId>(), userId, FoodSource.Recipe, null);
        food.ApplyRecipe(name, ingredients, cookedGrams, servings);
        return food;
    }

    public void Update(string name, string? brand, Nutrients per100G, IEnumerable<ServingSize>? servings)
    {
        if (IsRecipe) throw new InvalidOperationException("A recipe's values come from its ingredients.");
        Apply(name, brand, per100G, servings);
    }

    public void UpdateRecipe(string name, IEnumerable<RecipeIngredient> ingredients, decimal? cookedGrams, int? servings)
    {
        if (!IsRecipe) throw new InvalidOperationException("Only a recipe has ingredients.");
        ApplyRecipe(name, ingredients, cookedGrams, servings);
    }

    /// <summary>
    /// Takes the ingredients' current values (those still in the user's list) and works the recipe out again, so a
    /// changed ingredient applies the next time the recipe is logged. Entries logged before keep their values.
    /// </summary>
    public void RefreshRecipe(IEnumerable<Food> currentIngredients)
    {
        if (!IsRecipe) return;
        var current = currentIngredients.Where(f => f.UserId == UserId).ToDictionary(f => f.Id);
        var refreshed = _ingredients.Select(i => current.TryGetValue(i.FoodId, out var f) ? i.With(f) : i).ToList();
        // A change that would make the recipe implausible (say, an ingredient's calories typed 10× too high) is left
        // out until the recipe itself is edited; logging it keeps working with the values it had.
        if (!RecipePer100G(refreshed, CookedGrams).IsPlausiblePer100G()) return;
        ApplyRecipe(Name, refreshed, CookedGrams, RecipeServings);
    }

    /// <summary>
    /// What 100 g of a recipe holds: the ingredients' nutrients together, spread over the cooked weight (or, without
    /// one, the ingredients' weight). Cooking away water makes the same nutrients weigh less.
    /// </summary>
    public static Nutrients RecipePer100G(IReadOnlyCollection<RecipeIngredient> ingredients, decimal? cookedGrams)
    {
        var weight = cookedGrams ?? ingredients.Sum(i => i.Grams);
        if (weight <= 0) return Nutrients.Zero;
        var total = ingredients.Aggregate(Nutrients.Zero, (sum, i) => sum.Plus(i.Total));
        return total.Scale(100m / weight);
    }

    /// <summary>A recipe's description and steps; blank ones are dropped. Not a change to its values.</summary>
    public void SetInstructions(string? description, IEnumerable<string>? steps)
    {
        if (!IsRecipe) throw new InvalidOperationException("Only a recipe has steps.");
        var text = string.IsNullOrWhiteSpace(description) ? null : description.Trim();
        var next = (steps ?? []).Select(s => s.Trim()).Where(s => s.Length > 0).ToList();
        if (text == Description && next.SequenceEqual(_steps)) return;
        Description = text;
        _steps = next;
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    /// <summary>Sets or clears the food's picture. Not a change to its values, so days logged before stay as they are.</summary>
    public void SetIcon(string? icon)
    {
        var next = string.IsNullOrWhiteSpace(icon) ? null : icon.Trim();
        if (next == Icon) return;
        Icon = next;
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    /// <summary>
    /// The food's barcodes, replacing the ones it had. Not a change to its values. Uniqueness across your foods is the
    /// caller's to keep (a barcode on another food moves, see <see cref="RemoveBarcode"/>).
    /// </summary>
    public void SetBarcodes(IEnumerable<Barcode> barcodes)
    {
        var next = barcodes.Distinct().ToList();
        if (next.SequenceEqual(_barcodes)) return;
        _barcodes = next;
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    /// <summary>Takes a barcode off this food (it moved to another of your foods).</summary>
    public void RemoveBarcode(Barcode barcode)
    {
        if (_barcodes.Remove(barcode)) UpdatedAt = DateTime.UtcNow;
    }

    /// <summary>The nutrients in <paramref name="grams"/> of this food.</summary>
    public Nutrients For(decimal grams) => Per100G.Scale(grams / 100m);

    private void ApplyRecipe(string name, IEnumerable<RecipeIngredient> ingredients, decimal? cookedGrams, int? servings)
    {
        _ingredients = ingredients.ToList();
        if (_ingredients.Count == 0) throw new ArgumentException("A recipe needs at least one ingredient.", nameof(ingredients));
        CookedGrams = cookedGrams is { } g ? Math.Round(g, 1, MidpointRounding.AwayFromZero) : null;
        RecipeServings = servings;
        var weight = RecipeGrams;
        Asserts.EnsureGreaterThan(weight, 0m);
        var portions = servings is > 0 ? [ServingSize.Create(RecipeServingName, weight / servings.Value)] : new List<ServingSize>();
        Apply(name, null, RecipePer100G(_ingredients, CookedGrams), portions);
    }

    private void Apply(string name, string? brand, Nutrients per100G, IEnumerable<ServingSize>? servings)
    {
        Name = name?.Trim() ?? string.Empty;
        Brand = string.IsNullOrWhiteSpace(brand) ? null : brand.Trim();
        Per100G = per100G;
        _servings = (servings ?? []).ToList();
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(Name);
        Asserts.EnsureLessThan(Name.Length, MaxNameLength + 1);
        if (Brand is not null) Asserts.EnsureLessThan(Brand.Length, MaxBrandLength + 1);
        if (Icon is not null) Asserts.EnsureLessThan(Icon.Length, MaxIconLength + 1);
        Asserts.EnsureNotEmpty(Per100G);
        if (!Per100G.IsPlausiblePer100G())
            throw new ArgumentException("Per 100 g a food has at most 900 kcal and 100 g of macros.", nameof(Per100G));
        Asserts.EnsureLessThan(_servings.Count, MaxServings + 1);
        Asserts.EnsureLessThan(_ingredients.Count, MaxIngredients + 1);
        Asserts.EnsureLessThan(_barcodes.Count, MaxBarcodes + 1);
        if (Description is not null) Asserts.EnsureLessThan(Description.Length, MaxDescriptionLength + 1);
        Asserts.EnsureLessThan(_steps.Count, MaxSteps + 1);
        foreach (var step in _steps) Asserts.EnsureLessThan(step.Length, MaxStepLength + 1);
        if (IsRecipe && _barcodes.Count > 0)
            throw new ArgumentException("A recipe has no barcode.", nameof(Barcodes));
        if (IsRecipe != (_ingredients.Count > 0))
            throw new ArgumentException("Only a recipe has ingredients, and a recipe has at least one.", nameof(Ingredients));
        if (_ingredients.Any(i => i.FoodId == Id))
            throw new ArgumentException("A recipe can't contain itself.", nameof(Ingredients));
        if (CookedGrams is { } cooked) Asserts.EnsureGreaterThan(cooked, 0m);
        if (RecipeServings is { } count) { Asserts.EnsureGreaterThan(count, 0); Asserts.EnsureLessThan(count, MaxRecipeServings + 1); }
        if (_servings.Select(s => s.Name.ToLowerInvariant()).Distinct().Count() != _servings.Count)
            throw new ArgumentException("Each serving size needs its own name.", nameof(Servings));
    }
}

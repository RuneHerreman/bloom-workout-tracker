using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct FoodId(Guid Value) : IEntityId;

public enum FoodSource
{
    Manual,
    OpenFoodFacts,
    Import
}

/// <summary>
/// A food in someone's own list: what it is, its nutrients per 100 g and the portions it comes in.
/// Logging copies these values into the entry, so changing or deleting a food never rewrites a past day.
/// </summary>
public class Food : AggregateRoot<FoodId>
{
    public const int MaxNameLength = 120;
    public const int MaxBrandLength = 80;
    public const int MaxServings = 10;

    private List<ServingSize> _servings = [];

    public UserId UserId { get; private set; }
    public string Name { get; private set; } = string.Empty;
    public string? Brand { get; private set; }
    public Nutrients Per100G { get; private set; } = Nutrients.Zero;
    public IReadOnlyList<ServingSize> Servings => _servings.AsReadOnly();
    public FoodSource Source { get; private set; }
    /// <summary>The food's id where it came from (a barcode for Open Food Facts), so a second import reuses this copy.</summary>
    public string? ExternalId { get; private set; }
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

    public void Update(string name, string? brand, Nutrients per100G, IEnumerable<ServingSize>? servings)
        => Apply(name, brand, per100G, servings);

    /// <summary>The nutrients in <paramref name="grams"/> of this food.</summary>
    public Nutrients For(decimal grams) => Per100G.Scale(grams / 100m);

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
        Asserts.EnsureNotEmpty(Per100G);
        if (!Per100G.IsPlausiblePer100G())
            throw new ArgumentException("Per 100 g a food has at most 900 kcal and 100 g of macros.", nameof(Per100G));
        Asserts.EnsureLessThan(_servings.Count, MaxServings + 1);
        if (_servings.Select(s => s.Name.ToLowerInvariant()).Distinct().Count() != _servings.Count)
            throw new ArgumentException("Each serving size needs its own name.", nameof(Servings));
    }
}

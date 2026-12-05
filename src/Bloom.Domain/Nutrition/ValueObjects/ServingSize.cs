using Bloom.Domain.Shared;

namespace Bloom.Domain.Nutrition.ValueObjects;

/// <summary>A named portion of a food and what it weighs ("1 slice" = 30 g).</summary>
public record ServingSize : ValueObject
{
    public const int MaxNameLength = 40;
    public const decimal MaxGrams = 5000m;

    public string Name { get; init; } = string.Empty;
    public decimal Grams { get; init; }

    private ServingSize() { }

    private ServingSize(string name, decimal grams)
    {
        Name = name.Trim();
        Grams = Math.Round(grams, 1, MidpointRounding.AwayFromZero);
    }

    public static ServingSize Create(string name, decimal grams)
    {
        var s = new ServingSize(name, grams);
        s.Validate();
        return s;
    }

    private void Validate()
    {
        Asserts.EnsureNotEmpty(Name);
        Asserts.EnsureLessThan(Name.Length, MaxNameLength + 1);
        Asserts.EnsureGreaterThan(Grams, 0m);
        Asserts.EnsureLessThan(Grams, MaxGrams + 0.1m);
    }
}

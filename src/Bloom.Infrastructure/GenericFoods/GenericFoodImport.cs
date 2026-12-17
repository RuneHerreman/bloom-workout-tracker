namespace Bloom.Infrastructure.GenericFoods;

/// <summary>One dataset file that was imported into the generic foods: the seeder imports a file again only when it's missing here.</summary>
public sealed class GenericFoodImport
{
    public const int MaxFileLength = 200;

    /// <summary>The download's file name ("FoodData_Central_sr_legacy_food_json_2018-04.zip").</summary>
    public required string File { get; init; }
    public required DateTimeOffset ImportedAt { get; init; }
    public required int Count { get; init; }
}

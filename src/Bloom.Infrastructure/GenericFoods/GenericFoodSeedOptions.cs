namespace Bloom.Infrastructure.GenericFoods;

public sealed class GenericFoodSeedOptions
{
    public const string SectionName = "GenericFoods";

    /// <summary>Off = never download the datasets (tests, e2e); search then only has Open Food Facts and your own foods.</summary>
    public bool Seed { get; set; } = true;

    /// <summary>
    /// The USDA FoodData Central JSON downloads (public domain) that make up the generic foods. A file not yet imported is
    /// downloaded and imported in the background after startup; a newer release under a new file name is picked up the same way.
    /// </summary>
    public List<string> Sources { get; set; } =
    [
        "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_json_2026-10-29.zip",
        "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip",
        // Survey foods (FNDDS): coffee with milk, cappuccino, sandwiches and the like, 4 MB zipped (#277).
        "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_json_2024-10-31.zip",
    ];
}

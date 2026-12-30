namespace Bloom.Infrastructure.GenericFoods;

public sealed class GenericFoodSeedOptions
{
    public const string SectionName = "GenericFoods";

    /// <summary>Off = never download the datasets (tests, e2e); search then only has Open Food Facts and your own foods.</summary>
    public bool Seed { get; set; } = true;

    /// <summary>
    /// The downloads that make up the generic foods: USDA FoodData Central JSON (public domain), BLS, Ciqual and NEVO. A file not yet imported is
    /// downloaded and imported in the background after startup; a newer release under a new file name is picked up the same way.
    /// </summary>
    public List<string> Sources { get; set; } =
    [
        "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_json_2026-10-29.zip",
        "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip",
        // Survey foods (FNDDS): coffee with milk, cappuccino, sandwiches and the like, 4 MB zipped (#277).
        "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_json_2024-10-31.zip",
        // The German national database BLS 4.0 (CC BY 4.0, Max Rubner-Institut): 7,140 foods with German and English names, 14 MB (#275).
        "https://blsdb.de/assets/uploads/BLS_4_0_2025_DE.zip",
        // The French national table Ciqual 2025 (Open Licence, Anses): 3,484 foods with French and English names, 1.7 MB (#276).
        "https://ciqual.anses.fr/assets/cms-files/a1abf062ce2214a6/2025_11_03.7z",
        // The Dutch national table NEVO-online 2025/9.0 (CC BY 4.0, RIVM): 2,275 foods with Dutch and English names, 28 MB.
        "https://www.rivm.nl/sites/default/files/2026-12/NEVO2025_v9.0.zip",
    ];
}

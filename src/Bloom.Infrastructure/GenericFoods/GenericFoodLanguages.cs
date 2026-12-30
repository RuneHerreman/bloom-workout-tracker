namespace Bloom.Infrastructure.GenericFoods;

/// <summary>The language a dataset's own names are in (<see cref="GenericFood.LocalName"/>); null for USDA, which is English.</summary>
public static class GenericFoodLanguages
{
    public static string? Of(string dataset) => dataset switch
    {
        BlsDataset.Dataset => "de",
        CiqualDataset.Dataset => "fr",
        NevoDataset.Dataset => "nl",
        _ => null,
    };
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="ExternalId">The food's id in its database: a barcode, or a generic food's code ("usda:173944").</param>
/// <param name="Per100G">The food's values, filled in by the user where the database had gaps.</param>
/// <param name="Source">"OpenFoodFacts" (the default) or "Generic".</param>
public sealed record SaveDatabaseFoodInput(
    string ExternalId, string Name, string? Brand, NutrientsData Per100G, IReadOnlyList<ServingSizeData>? Servings = null,
    string? Source = null);

/// <param name="Created">False when the user already had this product and that copy came back unchanged.</param>
public sealed record SaveDatabaseFoodOutput(FoodData Food, bool Created);

/// <summary>
/// Copies a product or generic food from a food database into the user's foods, so logging it never depends on the database
/// being up. Saving the same product again returns the copy the user already has instead of a second one.
/// </summary>
public class SaveDatabaseFood(IUnitOfWork uow, ICurrentUser currentUser, ILogger<SaveDatabaseFood> logger)
    : IUseCase<SaveDatabaseFoodInput, SaveDatabaseFoodOutput>
{
    public async Task<SaveDatabaseFoodOutput> Execute(SaveDatabaseFoodInput input, CancellationToken ct = default)
    {
        var (source, externalId) = NutritionInput.DatabaseFood(input.Source, input.ExternalId);
        var repo = uow.Repo<IFoodRepository>();

        if (await repo.ByExternalId(currentUser.UserId, source, externalId, ct) is { } existing)
            return new SaveDatabaseFoodOutput(existing.ToData(), Created: false);

        NutritionInput.FoodNameAndBrand(input.Name, input.Brand);
        var per100G = NutritionInput.Nutrients(input.Per100G, per100G: true);
        var servings = NutritionInput.Servings(input.Servings);

        var food = Food.Create(currentUser.UserId, input.Name, input.Brand, per100G, servings, source, externalId);
        // A product's code finds it again when scanned, unless another of your foods already answers to it.
        if (source == FoodSource.OpenFoodFacts && Barcode.TryCreate(externalId, out var barcode)
            && (await repo.ByBarcode(currentUser.UserId, barcode.Code, ct)).Count == 0)
            food.SetBarcodes([barcode]);
        await repo.Save(food);
        await uow.Do(ct);

        logger.LogInformation("Food saved from the food database | User: {UserId} - Food: {FoodId}", currentUser.UserId, food.Id);
        return new SaveDatabaseFoodOutput(food.ToData(), Created: true);
    }
}

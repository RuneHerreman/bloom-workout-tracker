using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="Barcode">The product's barcode in the food database.</param>
/// <param name="Per100G">The product's values, filled in by the user where the database had gaps.</param>
public sealed record SaveDatabaseFoodInput(
    string Barcode, string Name, string? Brand, NutrientsData Per100G, IReadOnlyList<ServingSizeData>? Servings = null);

/// <param name="Created">False when the user already had this product and that copy came back unchanged.</param>
public sealed record SaveDatabaseFoodOutput(FoodData Food, bool Created);

/// <summary>
/// Copies a product from the food database into the user's foods, so logging it never depends on the database
/// being up. Saving the same product again returns the copy the user already has instead of a second one.
/// </summary>
public class SaveDatabaseFood(IUnitOfWork uow, ICurrentUser currentUser, ILogger<SaveDatabaseFood> logger)
    : IUseCase<SaveDatabaseFoodInput, SaveDatabaseFoodOutput>
{
    public async Task<SaveDatabaseFoodOutput> Execute(SaveDatabaseFoodInput input, CancellationToken ct = default)
    {
        var barcode = NutritionInput.Barcode(input.Barcode);
        var repo = uow.Repo<IFoodRepository>();

        if (await repo.ByExternalId(currentUser.UserId, FoodSource.OpenFoodFacts, barcode, ct) is { } existing)
            return new SaveDatabaseFoodOutput(existing.ToData(), Created: false);

        NutritionInput.FoodNameAndBrand(input.Name, input.Brand);
        var per100G = NutritionInput.Nutrients(input.Per100G, per100G: true);
        var servings = NutritionInput.Servings(input.Servings);

        var food = Food.Create(currentUser.UserId, input.Name, input.Brand, per100G, servings, FoodSource.OpenFoodFacts, barcode);
        await repo.Save(food);
        await uow.Do(ct);

        logger.LogInformation("Food saved from the food database | User: {UserId} - Food: {FoodId}", currentUser.UserId, food.Id);
        return new SaveDatabaseFoodOutput(food.ToData(), Created: true);
    }
}

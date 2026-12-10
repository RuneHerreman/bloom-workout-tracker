using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

public sealed record CreateFoodInput(
    string Name, string? Brand, NutrientsData Per100G, IReadOnlyList<ServingSizeData>? Servings = null, string? Icon = null,
    IReadOnlyList<string>? Barcodes = null, bool MoveBarcodes = false);

public sealed record CreateFoodOutput(FoodData Food);

/// <summary>Adds a food to your own list.</summary>
public class CreateFood(IUnitOfWork uow, ICurrentUser currentUser, ILogger<CreateFood> logger)
    : IUseCase<CreateFoodInput, CreateFoodOutput>
{
    public async Task<CreateFoodOutput> Execute(CreateFoodInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodNameAndBrand(input.Name, input.Brand);
        var per100G = NutritionInput.Nutrients(input.Per100G, per100G: true);
        var servings = NutritionInput.Servings(input.Servings);
        var barcodes = FoodBarcodes.Parse(input.Barcodes);

        var food = Food.Create(currentUser.UserId, input.Name, input.Brand, per100G, servings);
        food.SetIcon(NutritionInput.Icon(input.Icon));
        var repo = uow.Repo<IFoodRepository>();
        await FoodBarcodes.Set(repo, currentUser.UserId, food, barcodes, input.MoveBarcodes, ct);
        await repo.Save(food);
        await uow.Do(ct);

        logger.LogInformation("Food created | User: {UserId} - Food: {FoodId}", currentUser.UserId, food.Id);
        return new CreateFoodOutput(food.ToData());
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

public sealed record UpdateFoodInput(
    Guid FoodId, string Name, string? Brand, NutrientsData Per100G, IReadOnlyList<ServingSizeData>? Servings = null, string? Icon = null,
    IReadOnlyList<string>? Barcodes = null, bool MoveBarcodes = false);

public sealed record UpdateFoodOutput(FoodData Food);

/// <summary>Changes one of your foods. Days already logged keep the values they were logged with.</summary>
public class UpdateFood(IUnitOfWork uow, ICurrentUser currentUser, ILogger<UpdateFood> logger)
    : IUseCase<UpdateFoodInput, UpdateFoodOutput>
{
    public async Task<UpdateFoodOutput> Execute(UpdateFoodInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodNameAndBrand(input.Name, input.Brand);
        var per100G = NutritionInput.Nutrients(input.Per100G, per100G: true);
        var servings = NutritionInput.Servings(input.Servings);
        var barcodes = input.Barcodes is null ? null : FoodBarcodes.Parse(input.Barcodes);

        var repo = uow.Repo<IFoodRepository>();
        var food = await OwnFood.Load(repo, currentUser, input.FoodId);
        if (food.IsRecipe) throw new InvalidNutritionException("A recipe's values come from its ingredients; change those instead.");
        food.Update(input.Name, input.Brand, per100G, servings);
        food.SetIcon(NutritionInput.Icon(input.Icon));
        // Left out (an older client), the barcodes stay as they are.
        if (barcodes is not null) await FoodBarcodes.Set(repo, currentUser.UserId, food, barcodes, input.MoveBarcodes, ct);
        await repo.Save(food);
        await uow.Do(ct);

        logger.LogInformation("Food updated | User: {UserId} - Food: {FoodId}", currentUser.UserId, food.Id);
        return new UpdateFoodOutput(food.ToData());
    }
}

internal static class OwnFood
{
    /// <summary>The current user's food; someone else's is "not found" too, so ids can't be probed.</summary>
    public static async Task<Food> Load(IFoodRepository repo, ICurrentUser currentUser, Guid foodId)
    {
        var food = await repo.ById(new FoodId(foodId));
        if (!food.HasValue || food.Value.UserId != currentUser.UserId)
            throw new FoodNotFoundException($"Food not found | User: {currentUser.UserId.Value} - Food: {foodId}");
        return food.Value;
    }
}

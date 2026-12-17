using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <summary>One line of an edited meal: an amount of one of your foods, or one of the meal's items kept as it was.</summary>
/// <param name="Keep">The place (0-based) of an item in the meal as it is now, to keep it unchanged: a quick add, or a
/// food that was deleted since. The other fields are then ignored.</param>
public sealed record SavedMealLine(
    Guid? FoodId = null, decimal? Grams = null, string? ServingName = null, decimal? ServingCount = null, int? Keep = null);

public sealed record UpdateSavedMealInput(
    Guid SavedMealId, string Name, IReadOnlyList<SavedMealLine> Items, string? Icon = null, string? Description = null);

public sealed record UpdateSavedMealOutput(SavedMealData Meal);

/// <summary>Changes a saved meal. Entries already logged from it keep their values.</summary>
public class UpdateSavedMeal(IUnitOfWork uow, ICurrentUser currentUser, ILogger<UpdateSavedMeal> logger)
    : IUseCase<UpdateSavedMealInput, UpdateSavedMealOutput>
{
    public async Task<UpdateSavedMealOutput> Execute(UpdateSavedMealInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ISavedMealRepository>();
        var meal = await OwnSavedMeal.Load(repo, currentUser, input.SavedMealId);
        SavedMealInput.Texts(input.Name, input.Description, input.Icon);
        var lines = input.Items ?? [];
        SavedMealInput.Count(lines.Count);

        var picked = lines.Where(l => l.Keep is null).ToList();
        foreach (var line in picked) SavedMealInput.Amount(line.Grams ?? 0, line.ServingName);
        var foods = (await uow.Repo<IFoodRepository>()
                .WithIds(currentUser.UserId, picked.Select(l => new FoodId(l.FoodId ?? Guid.Empty)).ToList(), ct))
            .ToDictionary(f => f.Id.Value);

        var items = lines.Select(l =>
        {
            if (l.Keep is { } at)
                return at >= 0 && at < meal.Items.Count
                    ? meal.Items[at].Copy()
                    : throw new InvalidNutritionException("This meal has changed; open it again.");
            if (l.FoodId is not { } id || !foods.TryGetValue(id, out var food))
                throw new InvalidNutritionException("One of these foods no longer exists.");
            return MealItem.Of(food, l.Grams ?? 0, l.ServingName, l.ServingCount);
        }).ToList();

        meal.Update(input.Name, items, input.Icon, input.Description);
        await repo.Save(meal);
        await uow.Do(ct);

        logger.LogInformation("Saved meal updated | User: {UserId} - Meal: {SavedMealId}", currentUser.UserId, meal.Id);
        return new UpdateSavedMealOutput(meal.ToData());
    }
}

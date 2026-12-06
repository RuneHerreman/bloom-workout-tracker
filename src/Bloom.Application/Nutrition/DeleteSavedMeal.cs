using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

public sealed record DeleteSavedMealInput(Guid SavedMealId);

/// <summary>Removes a saved meal. What was logged from it stays.</summary>
public class DeleteSavedMeal(IUnitOfWork uow, ICurrentUser currentUser, ILogger<DeleteSavedMeal> logger) : IUseCase<DeleteSavedMealInput>
{
    public async Task Execute(DeleteSavedMealInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ISavedMealRepository>();
        var meal = await OwnSavedMeal.Load(repo, currentUser, input.SavedMealId);
        await repo.Remove(meal);
        await uow.Do(ct);
        logger.LogInformation("Saved meal deleted | User: {UserId} - Meal: {SavedMealId}", currentUser.UserId, meal.Id);
    }
}

internal static class OwnSavedMeal
{
    /// <summary>The current user's saved meal; someone else's is "not found" too.</summary>
    public static async Task<SavedMeal> Load(ISavedMealRepository repo, ICurrentUser currentUser, Guid id)
    {
        var meal = await repo.ById(new SavedMealId(id));
        if (!meal.HasValue || meal.Value.UserId != currentUser.UserId)
            throw new SavedMealNotFoundException($"Saved meal not found | User: {currentUser.UserId.Value} - Meal: {id}");
        return meal.Value;
    }
}

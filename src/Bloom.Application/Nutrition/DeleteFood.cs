using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

public sealed record DeleteFoodInput(Guid FoodId);

/// <summary>Removes a food from your list. Entries logged from it stay, with the values they were logged with.</summary>
public class DeleteFood(IUnitOfWork uow, ICurrentUser currentUser, ILogger<DeleteFood> logger) : IUseCase<DeleteFoodInput>
{
    public async Task Execute(DeleteFoodInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IFoodRepository>();
        var food = await OwnFood.Load(repo, currentUser, input.FoodId);
        await repo.Remove(food);
        await uow.Do(ct);
        logger.LogInformation("Food deleted | User: {UserId} - Food: {FoodId}", currentUser.UserId, food.Id);
    }
}

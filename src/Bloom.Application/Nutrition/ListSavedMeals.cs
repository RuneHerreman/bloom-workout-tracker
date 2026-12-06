using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

public sealed record ListSavedMealsInput;

public sealed record ListSavedMealsOutput(IReadOnlyList<SavedMealData> Meals);

/// <summary>The user's saved meals, by name.</summary>
public class ListSavedMeals(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<ListSavedMealsInput, ListSavedMealsOutput>
{
    public async Task<ListSavedMealsOutput> Execute(ListSavedMealsInput input, CancellationToken ct = default)
    {
        var meals = await uow.Repo<ISavedMealRepository>().ForUser(currentUser.UserId, ct);
        return new ListSavedMealsOutput(meals.Select(m => m.ToData()).ToList());
    }
}

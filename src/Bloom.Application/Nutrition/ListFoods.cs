using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

public sealed record ListFoodsInput(string? Search = null);

public sealed record ListFoodsOutput(IReadOnlyList<FoodData> Foods);

/// <summary>Your foods by name; with a search, those whose name or brand contains it.</summary>
public class ListFoods(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<ListFoodsInput, ListFoodsOutput>
{
    public async Task<ListFoodsOutput> Execute(ListFoodsInput input, CancellationToken ct = default)
    {
        var foods = await uow.Repo<IFoodRepository>().ForUser(currentUser.UserId, input.Search?.Trim(), ct: ct);
        return new ListFoodsOutput(foods.Select(f => f.ToData()).ToList());
    }
}

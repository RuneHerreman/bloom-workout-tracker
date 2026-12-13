using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="Foods">The foods on the plate.</param>
/// <param name="Today">The client's date; the <see cref="FoodPairs.Days"/> days up to it count.</param>
public sealed record GetFoodsGoingWithInput(IReadOnlyList<Guid> Foods, DateOnly Today);

/// <param name="Grams">How much you usually have with it.</param>
/// <param name="With">The food on the plate it goes with: <paramref name="Times"/> of the <paramref name="Of"/> times you had that.</param>
public sealed record GoesWithData(FoodData Food, decimal Grams, string With, int Times, int Of);

public sealed record GetFoodsGoingWithOutput(IReadOnlyList<GoesWithData> Foods);

/// <summary>What you usually eat along with the foods on the plate (#180).</summary>
public class GetFoodsGoingWith(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetFoodsGoingWithInput, GetFoodsGoingWithOutput>
{
    public const int MaxPlate = 30;

    public async Task<GetFoodsGoingWithOutput> Execute(GetFoodsGoingWithInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.Today);
        if (input.Foods.Count > MaxPlate) throw new InvalidNutritionException($"At most {MaxPlate} foods.");
        var baskets = await FoodHistory.Baskets(uow, currentUser, input.Today, TimeSpan.Zero, ct);
        if (baskets is null || input.Foods.Count == 0) return new GetFoodsGoingWithOutput([]);

        var plate = input.Foods.ToHashSet();
        var foods = await FoodHistory.Foods(uow, currentUser, baskets.SelectMany(b => b.Foods.Keys), ct);
        var pairs = FoodPairs.GoesWith(baskets, plate.Where(foods.ContainsKey).ToHashSet(), foods.Keys.ToHashSet());
        return new GetFoodsGoingWithOutput(pairs.Select(p => new GoesWithData(foods[p.Food], p.Grams, foods[p.With].Name, p.Times, p.Of)).ToList());
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The client's date; the last <see cref="GetRecentFoods.Days"/> days up to it count.</param>
public sealed record GetRecentFoodsInput(DateOnly Today);

public sealed record GetRecentFoodsOutput(IReadOnlyList<RecentFoodData> Foods);

/// <summary>
/// The foods logged in the last weeks, most often logged first (then most recent), each with the amount logged the
/// last time. Quick adds and foods since deleted are left out.
/// </summary>
public class GetRecentFoods(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput>
{
    public const int Days = 30;
    public const int Limit = 10;

    public async Task<GetRecentFoodsOutput> Execute(GetRecentFoodsInput input, CancellationToken ct = default)
    {
        NutritionInput.Date(input.Today);
        var userId = currentUser.UserId;

        var days = await uow.Repo<IFoodDayRepository>().ForUser(userId, input.Today.AddDays(-(Days - 1)), input.Today, ct);
        var ranked = days
            .SelectMany(d => d.Entries.Where(e => e.FoodId is not null && e.Grams is not null).Select(e => (d.Date, Entry: e)))
            .GroupBy(x => x.Entry.FoodId!.Value)
            .Select(g =>
            {
                var last = g.OrderByDescending(x => x.Date).ThenByDescending(x => x.Entry.LoggedAt).First();
                return (FoodId: g.Key, Times: g.Count(), Last: last);
            })
            .OrderByDescending(x => x.Times)
            .ThenByDescending(x => x.Last.Date)
            .ThenByDescending(x => x.Last.Entry.LoggedAt)
            .ToList();
        if (ranked.Count == 0) return new GetRecentFoodsOutput([]);

        var foods = (await uow.Repo<IFoodRepository>().WithIds(userId, ranked.Select(r => r.FoodId).ToList(), ct))
            .ToDictionary(f => f.Id);
        var recent = ranked
            .Where(r => foods.ContainsKey(r.FoodId))
            .Take(Limit)
            .Select(r => new RecentFoodData(foods[r.FoodId].ToData(), r.Last.Entry.Grams!.Value,
                r.Last.Entry.ServingName, r.Last.Entry.ServingCount, r.Times))
            .ToList();
        return new GetRecentFoodsOutput(recent);
    }
}

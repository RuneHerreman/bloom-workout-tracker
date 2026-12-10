using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The client's date; the last <see cref="GetRecentFoods.Days"/> days up to it count.</param>
/// <param name="At">The time being logged for: foods you usually eat around that time of day come first.</param>
public sealed record GetRecentFoodsInput(DateOnly Today, DateTime? At = null);

public sealed record GetRecentFoodsOutput(IReadOnlyList<RecentFoodData> Foods);

/// <summary>
/// The foods logged in the last weeks, most often logged first (then most recent), each with the amount logged the
/// last time. Quick adds and foods since deleted are left out. With a time, foods logged within
/// <see cref="Window"/> of that time of day come first, with the amount you had then.
/// </summary>
public class GetRecentFoods(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput>
{
    public const int Days = 30;
    /// <summary>More than a list shows: clients also look up last time's amount of a food found by searching.</summary>
    public const int Limit = 100;
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(90);

    /// <summary>Whether two moments are within <see cref="Window"/> of each other's time of day (across midnight too).</summary>
    public static bool AroundTimeOfDay(DateTime a, DateTime b)
    {
        var minutes = Math.Abs(a.ToUniversalTime().TimeOfDay.TotalMinutes - b.ToUniversalTime().TimeOfDay.TotalMinutes);
        return Math.Min(minutes, 1440 - minutes) <= Window.TotalMinutes;
    }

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
                var around = input.At is { } at ? g.Where(x => AroundTimeOfDay(x.Entry.LoggedAt, at)).ToList() : [];
                var last = (around.Count > 0 ? around : g.ToList())
                    .OrderByDescending(x => x.Date).ThenByDescending(x => x.Entry.LoggedAt).First();
                return (FoodId: g.Key, Times: g.Count(), Around: around.Count, Last: last);
            })
            .OrderByDescending(x => x.Around)
            .ThenByDescending(x => x.Times)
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
                r.Last.Entry.ServingName, r.Last.Entry.ServingCount, r.Times, r.Around))
            .ToList();
        return new GetRecentFoodsOutput(recent);
    }
}

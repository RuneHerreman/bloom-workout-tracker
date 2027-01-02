using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;

namespace Bloom.Application.Nutrition;

/// <param name="From">The client's date: the first day.</param>
/// <param name="At">Now: what was logged before it is eaten already.</param>
/// <param name="Days">How many days from <paramref name="From"/>.</param>
public sealed record GetShoppingListInput(DateOnly From, DateTimeOffset At, int Days = 7);

/// <param name="Key">The same for the same food every time, to remember what was ticked off.</param>
/// <param name="Grams">Everything planned of it together; null when it was planned without an amount.</param>
/// <param name="ServingName">The portion it was planned in, when that was the same one every time.</param>
/// <param name="Until">The last day it's planned on.</param>
public sealed record ShoppingItemData(
    string Key, string Name, string? Brand, string? Icon, decimal? Grams, string? ServingName, decimal? ServingCount, DateOnly Until);

/// <param name="Items">By name. Empty when nothing is planned, or Nutrition is off.</param>
public sealed record GetShoppingListOutput(IReadOnlyList<ShoppingItemData> Items);

/// <summary>What you need for the food planned from now on: amounts of the same food added up, recipes as their ingredients.</summary>
public class GetShoppingList(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetShoppingListInput, GetShoppingListOutput>
{
    public const int MaxDays = 31;

    private sealed record Need(FoodId? Food, string Name, string? Brand, decimal? Grams, string? Serving, decimal? Count, DateOnly Date);

    public async Task<GetShoppingListOutput> Execute(GetShoppingListInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.From);
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue || !user.Value.Preferences.NutritionModule) return new GetShoppingListOutput([]);

        var to = input.From.AddDays(Math.Clamp(input.Days, 1, MaxDays) - 1);
        var planned = (await uow.Repo<IFoodDayRepository>().ForUser(currentUser.UserId, input.From, to, ct))
            .SelectMany(d => d.Entries.Where(e => !e.IsWater && e.LoggedAt > input.At.UtcDateTime).Select(e => (d.Date, Entry: e)))
            .ToList();

        var repo = uow.Repo<IFoodRepository>();
        var foods = await Foods(planned.Select(p => p.Entry.FoodId).OfType<FoodId>());
        var needs = planned.SelectMany(p => Needs(p.Date, p.Entry, foods)).ToList();
        foreach (var (id, food) in await Foods(needs.Select(n => n.Food).OfType<FoodId>().Where(id => !foods.ContainsKey(id)))) foods[id] = food;

        var items = needs.GroupBy(Key).Select(g =>
        {
            var last = g.Last();
            var food = last.Food is { } id ? foods.GetValueOrDefault(id) : null;
            var oneServing = last.Serving is not null && g.All(n => n.Serving == last.Serving && n.Count is not null);
            return new ShoppingItemData(g.Key, food?.Name ?? last.Name, food is null ? last.Brand : food.Brand, food?.Icon,
                g.Any(n => n.Grams is null) ? null : Math.Round(g.Sum(n => n.Grams!.Value), 1),
                oneServing ? last.Serving : null, oneServing ? Math.Round(g.Sum(n => n.Count!.Value), 2) : null, g.Max(n => n.Date));
        }).OrderBy(i => i.Name, StringComparer.OrdinalIgnoreCase).ToList();
        return new GetShoppingListOutput(items);

        async Task<Dictionary<FoodId, Food>> Foods(IEnumerable<FoodId> ids)
        {
            var wanted = ids.Distinct().ToList();
            return wanted.Count == 0 ? [] : (await repo.WithIds(currentUser.UserId, wanted, ct)).ToDictionary(f => f.Id);
        }
    }

    private static string Key(Need n) => n.Food is { } id ? id.Value.ToString() : n.Name.Trim().ToLowerInvariant();

    /// <summary>The food itself, or for a recipe its ingredients for the amount planned.</summary>
    private static IEnumerable<Need> Needs(DateOnly date, FoodEntry e, Dictionary<FoodId, Food> foods)
    {
        if (e.FoodId is not { } id || e.Grams is not { } grams || !foods.TryGetValue(id, out var food) || !food.IsRecipe || food.RecipeGrams <= 0)
            return [new Need(e.FoodId, e.Name, e.Brand, e.Grams, e.ServingName, e.ServingCount, date)];
        var part = grams / food.RecipeGrams;
        return food.Ingredients.Select(i => new Need(i.FoodId, i.Name, null, i.Grams * part, i.ServingName, i.ServingCount * part, date));
    }
}

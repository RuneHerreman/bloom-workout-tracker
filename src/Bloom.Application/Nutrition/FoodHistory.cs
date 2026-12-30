using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>The eating occasions of the last <see cref="FoodPairs.Days"/> days, for the food recommendations (#180).</summary>
internal static class FoodHistory
{
    /// <summary>
    /// Null when Nutrition or Food suggestions is off. Quick adds and imported entries have no food and are left out, unless
    /// <paramref name="quickAdds"/> is given: then they take part as <see cref="QuickFoods"/>, which it collects.
    /// </summary>
    public static async Task<IReadOnlyList<Basket>?> Baskets(
        IUnitOfWork uow, ICurrentUser currentUser, DateOnly today, TimeSpan offset, CancellationToken ct, IDictionary<Guid, FoodData>? quickAdds = null)
    {
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var prefs = found.Value.Preferences;
        if (!prefs.NutritionModule || !prefs.FoodSuggestions) return null;

        // An entry as a food and its grams; null when it takes no part.
        (Guid Id, decimal Grams, FoodEntry Entry)? Item(FoodEntry e)
        {
            if (e.FoodId is { } food) return e.Grams is { } grams ? (food.Value, grams, e) : null;
            if (quickAdds is null || QuickFoods.IdOf(e) is not { } id) return null;
            quickAdds[id] = QuickFoods.ToFood(id, e);   // days come oldest first, so the last time's values stay
            return (id, QuickFoods.Grams, e);
        }

        var days = await uow.Repo<IFoodDayRepository>().ForUser(currentUser.UserId, today.AddDays(-(FoodPairs.Days - 1)), today, ct);
        return days.OrderBy(d => d.Date).SelectMany(day => EatingPattern
                .Group(day.Entries.Select(Item).OfType<(Guid Id, decimal Grams, FoodEntry Entry)>(), i => i.Entry.LoggedAt.Ticks / TimeSpan.TicksPerMinute)
                .Select(occasion => new Basket(day.Date,
                    (int)occasion[0].Entry.LoggedAt.Add(offset).TimeOfDay.TotalMinutes,
                    occasion.GroupBy(i => i.Id).ToDictionary(g => g.Key, g => g.Sum(i => i.Grams)))))
            .ToList();
    }

    /// <summary>Those of these foods that still exist, by id; <paramref name="quickAdds"/> are there as they are.</summary>
    public static async Task<Dictionary<Guid, FoodData>> Foods(
        IUnitOfWork uow, ICurrentUser currentUser, IEnumerable<Guid> ids, CancellationToken ct, IDictionary<Guid, FoodData>? quickAdds = null)
    {
        var wanted = ids.Distinct().ToList();
        var foods = (await uow.Repo<IFoodRepository>().WithIds(currentUser.UserId,
                wanted.Where(id => quickAdds?.ContainsKey(id) != true).Select(id => new FoodId(id)).ToList(), ct))
            .ToDictionary(f => f.Id.Value, f => f.ToData());
        foreach (var id in wanted)
            if (quickAdds is not null && quickAdds.TryGetValue(id, out var quick)) foods[id] = quick;
        return foods;
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>The eating occasions of the last <see cref="FoodPairs.Days"/> days, for the food recommendations (#180).</summary>
internal static class FoodHistory
{
    /// <summary>Null when Nutrition or Food suggestions is off. Quick adds and imported entries have no food and are left out.</summary>
    public static async Task<IReadOnlyList<Basket>?> Baskets(
        IUnitOfWork uow, ICurrentUser currentUser, DateOnly today, TimeSpan offset, CancellationToken ct)
    {
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var prefs = found.Value.Preferences;
        if (!prefs.NutritionModule || !prefs.FoodSuggestions) return null;

        var days = await uow.Repo<IFoodDayRepository>().ForUser(currentUser.UserId, today.AddDays(-(FoodPairs.Days - 1)), today, ct);
        return days.SelectMany(day => EatingPattern
                .Group(day.Entries.Where(e => e.FoodId is not null && e.Grams is not null), e => e.LoggedAt.Ticks / TimeSpan.TicksPerMinute)
                .Select(occasion => new Basket(day.Date,
                    (int)occasion[0].LoggedAt.Add(offset).TimeOfDay.TotalMinutes,
                    occasion.GroupBy(e => e.FoodId!.Value.Value).ToDictionary(g => g.Key, g => g.Sum(e => e.Grams!.Value)))))
            .ToList();
    }

    /// <summary>Those of these foods that still exist, by id.</summary>
    public static async Task<Dictionary<Guid, FoodData>> Foods(
        IUnitOfWork uow, ICurrentUser currentUser, IEnumerable<Guid> ids, CancellationToken ct) =>
        (await uow.Repo<IFoodRepository>().WithIds(currentUser.UserId, ids.Distinct().Select(id => new FoodId(id)).ToList(), ct))
            .ToDictionary(f => f.Id.Value, f => f.ToData());
}

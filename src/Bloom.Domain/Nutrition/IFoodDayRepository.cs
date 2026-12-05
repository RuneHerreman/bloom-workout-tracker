using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public interface IFoodDayRepository : IRepository<FoodDay, FoodDayId>
{
    Task<FoodDay?> OnDate(UserId userId, DateOnly date, CancellationToken ct = default);

    /// <summary>The user's days in a date range (inclusive), oldest first.</summary>
    Task<IReadOnlyList<FoodDay>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default);
}

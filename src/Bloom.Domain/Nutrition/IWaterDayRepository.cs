using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public interface IWaterDayRepository : IRepository<WaterDay, WaterDayId>
{
    Task<WaterDay?> OnDate(UserId userId, DateOnly date, CancellationToken ct = default);
}

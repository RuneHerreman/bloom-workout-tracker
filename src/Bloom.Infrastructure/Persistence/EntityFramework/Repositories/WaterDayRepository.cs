using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class WaterDayRepository(DomainDbContext context)
    : EfCoreGenericRepository<WaterDay, WaterDayId>(context), IWaterDayRepository
{
    public Task<WaterDay?> OnDate(UserId userId, DateOnly date, CancellationToken ct = default) =>
        Context.WaterDays.FirstOrDefaultAsync(d => d.UserId == userId && d.Date == date, ct);
}

using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class WellnessCheckInRepository(DomainDbContext context)
    : EfCoreGenericRepository<WellnessCheckIn, WellnessCheckInId>(context), IWellnessCheckInRepository
{
    public async Task<IReadOnlyList<WellnessCheckIn>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        await Context.Set<WellnessCheckIn>()
            .Where(c => c.UserId == userId && c.Date >= from && c.Date <= to)
            .OrderBy(c => c.Date)
            .ToListAsync(ct);
}

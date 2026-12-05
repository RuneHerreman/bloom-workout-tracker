using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class DailyActivityRepository(DomainDbContext context)
    : EfCoreGenericRepository<DailyActivity, DailyActivityId>(context), IDailyActivityRepository
{
    public Task<DailyActivity?> BySourceAndExternalId(UserId userId, HealthDataSource source, string externalId, CancellationToken ct = default)
    {
        var key = externalId.Trim();
        return Context.Set<DailyActivity>().FirstOrDefaultAsync(m => m.UserId == userId && m.Source == source && m.ExternalId == key, ct);
    }

    public async Task<IReadOnlyList<DailyActivity>> BySourceAndExternalIds(UserId userId, HealthDataSource source, IReadOnlyCollection<string> externalIds, CancellationToken ct = default)
    {
        var keys = externalIds.Select(id => id.Trim()).Distinct().ToList();
        if (keys.Count == 0) return [];
        return await Context.Set<DailyActivity>()
            .Where(m => m.UserId == userId && m.Source == source && keys.Contains(m.ExternalId))
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<DailyActivity>> BySource(UserId userId, HealthDataSource source, CancellationToken ct = default) =>
        await Context.Set<DailyActivity>().Where(m => m.UserId == userId && m.Source == source).ToListAsync(ct);

    public async Task<IReadOnlyList<DailyActivity>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        await Context.Set<DailyActivity>()
            .Where(m => m.UserId == userId && m.Date >= from && m.Date <= to)
            .OrderBy(m => m.Date)
            .ToListAsync(ct);
}

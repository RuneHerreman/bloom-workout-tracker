using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class HeartMetricsRepository(DomainDbContext context)
    : EfCoreGenericRepository<HeartMetrics, HeartMetricsId>(context), IHeartMetricsRepository
{
    public Task<HeartMetrics?> BySourceAndExternalId(UserId userId, HealthDataSource source, string externalId, CancellationToken ct = default)
    {
        var key = externalId.Trim();
        return Context.Set<HeartMetrics>().FirstOrDefaultAsync(m => m.UserId == userId && m.Source == source && m.ExternalId == key, ct);
    }

    public async Task<IReadOnlyList<HeartMetrics>> BySourceAndExternalIds(UserId userId, HealthDataSource source, IReadOnlyCollection<string> externalIds, CancellationToken ct = default)
    {
        var keys = externalIds.Select(id => id.Trim()).Distinct().ToList();
        if (keys.Count == 0) return [];
        return await Context.Set<HeartMetrics>()
            .Where(m => m.UserId == userId && m.Source == source && keys.Contains(m.ExternalId))
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<HeartMetrics>> BySource(UserId userId, HealthDataSource source, CancellationToken ct = default) =>
        await Context.Set<HeartMetrics>().Where(m => m.UserId == userId && m.Source == source).ToListAsync(ct);

    public async Task<IReadOnlyList<HeartMetrics>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        await Context.Set<HeartMetrics>()
            .Where(m => m.UserId == userId && m.Date >= from && m.Date <= to)
            .OrderBy(m => m.Date)
            .ToListAsync(ct);
}

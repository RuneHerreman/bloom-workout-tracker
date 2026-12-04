using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class SleepSessionRepository(DomainDbContext context)
    : EfCoreGenericRepository<SleepSession, SleepSessionId>(context), ISleepSessionRepository
{
    public Task<SleepSession?> BySourceAndExternalId(UserId userId, HealthDataSource source, string externalId, CancellationToken ct = default)
    {
        var key = externalId.Trim();
        return Context.Set<SleepSession>().FirstOrDefaultAsync(m => m.UserId == userId && m.Source == source && m.ExternalId == key, ct);
    }

    public async Task<IReadOnlyList<SleepSession>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        await Context.Set<SleepSession>()
            .Where(m => m.UserId == userId && m.Date >= from && m.Date <= to)
            .OrderBy(m => m.Date)
            .ToListAsync(ct);
}

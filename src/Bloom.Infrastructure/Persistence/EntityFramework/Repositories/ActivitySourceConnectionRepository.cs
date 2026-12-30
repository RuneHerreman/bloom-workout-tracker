using Aornis;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class ActivitySourceConnectionRepository(DomainDbContext context)
    : EfCoreGenericRepository<ActivitySourceConnection, ActivitySourceConnectionId>(context), IActivitySourceConnectionRepository
{
    public async Task<Optional<ActivitySourceConnection>> ByUserId(UserId userId, string source, CancellationToken ct = default) =>
        Optional.Of(await Context.ActivitySourceConnections.FirstOrDefaultAsync(c => c.UserId == userId && c.Source == source, ct));

    public async Task<Optional<ActivitySourceConnection>> ByExternalAccount(string source, string externalAccountId, CancellationToken ct = default) =>
        Optional.Of(await Context.ActivitySourceConnections.FirstOrDefaultAsync(c => c.Source == source && c.ExternalAccountId == externalAccountId, ct));

    public async Task<IReadOnlyList<ActivitySourceConnection>> OfUser(UserId userId, CancellationToken ct = default) =>
        await Context.ActivitySourceConnections.Where(c => c.UserId == userId).ToListAsync(ct);

    public async Task<IReadOnlyList<ActivitySourceConnection>> All(CancellationToken ct = default) =>
        await Context.ActivitySourceConnections.ToListAsync(ct);

    public async Task<IReadOnlyList<ActivitySourceConnection>> BySource(string source, CancellationToken ct = default) =>
        await Context.ActivitySourceConnections.Where(c => c.Source == source).ToListAsync(ct);
}

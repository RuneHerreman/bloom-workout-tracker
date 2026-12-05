using Aornis;
using Bloom.Domain.GoogleHealth;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class GoogleHealthConnectionRepository(DomainDbContext context)
    : EfCoreGenericRepository<GoogleHealthConnection, GoogleHealthConnectionId>(context), IGoogleHealthConnectionRepository
{
    public async Task<Optional<GoogleHealthConnection>> ByUserId(UserId userId, CancellationToken ct = default) =>
        Optional.Of(await Context.GoogleHealthConnections.FirstOrDefaultAsync(c => c.UserId == userId, ct));

    public async Task<Optional<GoogleHealthConnection>> ByHealthUserId(string healthUserId, CancellationToken ct = default)
    {
        var key = healthUserId.Trim();
        return Optional.Of(await Context.GoogleHealthConnections.FirstOrDefaultAsync(c => c.HealthUserId == key, ct));
    }

    public async Task<IReadOnlyList<GoogleHealthConnection>> All(CancellationToken ct = default) =>
        await Context.GoogleHealthConnections.OrderBy(c => c.ConnectedAt).ToListAsync(ct);
}

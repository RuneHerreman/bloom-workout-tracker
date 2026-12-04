using Bloom.Domain.AccessTokens;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class AccessTokenRepository(DomainDbContext context)
    : EfCoreGenericRepository<AccessToken, AccessTokenId>(context), IAccessTokenRepository
{
    public async Task<IReadOnlyList<AccessToken>> ForUser(UserId userId, CancellationToken ct = default) =>
        await Context.AccessTokens
            .Where(t => t.UserId == userId)
            .OrderByDescending(t => t.CreatedAt)
            .ToListAsync(ct);

    public Task<AccessToken?> BySecretHash(string secretHash, CancellationToken ct = default) =>
        Context.AccessTokens.FirstOrDefaultAsync(t => t.SecretHash == secretHash, ct);
}

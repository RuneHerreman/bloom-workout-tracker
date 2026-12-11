using Bloom.Domain.PasswordResets;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class PasswordResetRepository(DomainDbContext context)
    : EfCoreGenericRepository<PasswordReset, PasswordResetId>(context), IPasswordResetRepository
{
    public Task<PasswordReset?> ForUser(UserId userId, CancellationToken ct = default) =>
        Context.PasswordResets.FirstOrDefaultAsync(r => r.UserId == userId, ct);

    public Task<PasswordReset?> BySecretHash(string secretHash, CancellationToken ct = default) =>
        Context.PasswordResets.FirstOrDefaultAsync(r => r.SecretHash == secretHash, ct);
}

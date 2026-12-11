using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.PasswordResets;

public interface IPasswordResetRepository : IRepository<PasswordReset, PasswordResetId>
{
    Task<PasswordReset?> ForUser(UserId userId, CancellationToken ct = default);

    Task<PasswordReset?> BySecretHash(string secretHash, CancellationToken ct = default);
}

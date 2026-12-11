using Bloom.Application.Contracts.Ports;
using Bloom.Domain.PasswordResets;
using Bloom.Domain.Users;

namespace Bloom.Application.Users;

public sealed record CheckPasswordResetInput(string Secret);

public sealed record CheckPasswordResetOutput(bool Usable);

/// <summary>Whether a reset link still works, to say so before someone thinks up a new password.</summary>
public class CheckPasswordReset(IUnitOfWork uow, IPasswordResetSecrets secrets, TimeProvider time)
    : IUseCase<CheckPasswordResetInput, CheckPasswordResetOutput>
{
    public async Task<CheckPasswordResetOutput> Execute(CheckPasswordResetInput input, CancellationToken ct = default)
    {
        var reset = await uow.Repo<IPasswordResetRepository>().BySecretHash(secrets.Hash(input.Secret), ct);
        if (reset is null) return new CheckPasswordResetOutput(false);

        var user = await uow.Repo<IUserRepository>().ById(reset.UserId);
        return new CheckPasswordResetOutput(
            user.HasValue && reset.IsUsable(SessionTicket.StampOf(user.Value), time.GetUtcNow().UtcDateTime));
    }
}

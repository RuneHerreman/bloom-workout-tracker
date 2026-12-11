using Bloom.Application.Contracts.Ports;
using Bloom.Domain.PasswordResets;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Users;

public sealed record ResetPasswordInput(string Secret, string NewPassword);

public sealed record ResetPasswordOutput;

/// <summary>Sets a new password with a reset link. Ends every session, like any password change, and uses the link up.</summary>
public class ResetPassword(
    IUnitOfWork uow,
    IPasswordResetSecrets secrets,
    IPasswordHasher passwordHasher,
    IAttemptLimit attempts,
    TimeProvider time,
    ILogger<ResetPassword> logger
) : IUseCase<ResetPasswordInput, ResetPasswordOutput>
{
    public async Task<ResetPasswordOutput> Execute(ResetPasswordInput input, CancellationToken ct = default)
    {
        var resets = uow.Repo<IPasswordResetRepository>();
        var users = uow.Repo<IUserRepository>();

        var reset = await resets.BySecretHash(secrets.Hash(input.Secret), ct) ?? throw Invalid();
        var user = await users.ById(reset.UserId);
        if (!user.HasValue || !reset.IsUsable(SessionTicket.StampOf(user.Value), time.GetUtcNow().UtcDateTime))
            throw Invalid();

        user.Value.ChangePassword(passwordHasher.HashPassword(input.NewPassword));
        await users.Save(user.Value);
        await resets.Remove(reset);
        await uow.Do(ct);

        // Whoever mistyped the old password until it was blocked can sign in with the new one right away.
        attempts.Clear(LoginUser.AttemptKey(user.Value.Email));
        logger.LogInformation("Password reset | UserId: {UserId}", user.Value.Id);
        return new ResetPasswordOutput();
    }

    private static PasswordResetLinkInvalidException Invalid() =>
        new("This link was already used, replaced by a newer one, or is over an hour old.");
}

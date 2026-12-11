using Bloom.Application.Contracts.Ports;
using Bloom.Domain.PasswordResets;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Users;

public sealed record CreatePasswordResetInput(string Email);

/// <param name="Secret">Goes in the link and nowhere else: it can't be shown again.</param>
public sealed record CreatePasswordResetOutput(string Secret, string Email, string Name);

/// <summary>Makes a reset link's secret for an account, replacing the one before.</summary>
public class CreatePasswordReset(IUnitOfWork uow, IPasswordResetSecrets secrets, TimeProvider time)
    : IUseCase<CreatePasswordResetInput, CreatePasswordResetOutput>
{
    public async Task<CreatePasswordResetOutput> Execute(CreatePasswordResetInput input, CancellationToken ct = default)
    {
        var found = await uow.Repo<IUserRepository>().ByEmail(Email.Create(input.Email));
        if (!found.HasValue)
            throw new UserNotFoundException("No account has this email address.");

        var user = found.Value;
        var secret = secrets.NewSecret();
        var now = time.GetUtcNow().UtcDateTime;
        var stamp = SessionTicket.StampOf(user);

        var resets = uow.Repo<IPasswordResetRepository>();
        var reset = await resets.ForUser(user.Id, ct);
        if (reset is null)
            reset = PasswordReset.Create(user.Id, secrets.Hash(secret), stamp, now);
        else
            reset.Renew(secrets.Hash(secret), stamp, now);

        await resets.Save(reset);
        await uow.Do(ct);

        var name = string.IsNullOrWhiteSpace(user.FirstName) ? user.Username.Value : user.FirstName;
        return new CreatePasswordResetOutput(secret, user.Email.Value, name);
    }
}

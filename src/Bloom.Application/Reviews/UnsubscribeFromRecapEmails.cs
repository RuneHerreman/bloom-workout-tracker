using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Reviews;

public sealed record UnsubscribeFromRecapEmailsInput(string Token);

public sealed record UnsubscribeFromRecapEmailsOutput;

/// <summary>
/// The "stop recap emails" link: switches both recap settings off, without signing in. A link sent to an address the
/// account no longer has does nothing.
/// </summary>
public sealed class UnsubscribeFromRecapEmails(IUnsubscribeTokens tokens, IUnitOfWork uow)
    : IUseCase<UnsubscribeFromRecapEmailsInput, UnsubscribeFromRecapEmailsOutput>
{
    public async Task<UnsubscribeFromRecapEmailsOutput> Execute(UnsubscribeFromRecapEmailsInput input, CancellationToken ct = default)
    {
        var request = tokens.Read(input.Token) ?? throw new BloomGeneralException("This link doesn't work.");
        var found = await uow.Repo<IUserRepository>().ById(new UserId(request.UserId));
        if (!found.HasValue || found.Value.Email.Value != request.Email)
            throw new BloomGeneralException("This link doesn't work.");

        var user = found.Value;
        user.UpdatePreferences(new PreferenceChanges { WeeklyRecapEmail = false, MonthlyRecapEmail = false });
        await uow.Save<IUserRepository>(user);
        await uow.Do(ct);
        return new UnsubscribeFromRecapEmailsOutput();
    }
}

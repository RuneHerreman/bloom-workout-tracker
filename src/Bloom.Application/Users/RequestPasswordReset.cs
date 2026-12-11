using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Users;

public sealed record RequestPasswordResetInput(string Email);

public sealed record RequestPasswordResetOutput;

/// <summary>Takes a request for a reset link. Does the same whether or not the address has an account.</summary>
public class RequestPasswordReset(IEmailSender sender, IAppLinks links, IPasswordResetInbox inbox, IAttemptLimit attempts)
    : IUseCase<RequestPasswordResetInput, RequestPasswordResetOutput>
{
    /// <summary>Emails to one address before it has to wait, so nobody can flood someone's mailbox.</summary>
    public const int MaxRequests = 3;

    public Task<RequestPasswordResetOutput> Execute(RequestPasswordResetInput input, CancellationToken ct = default)
    {
        if (!sender.IsConfigured || !links.IsConfigured)
            throw new EmailNotConfiguredException("This Bloom can't send email. Ask whoever runs it for a reset link.");

        var key = KeyFor(input.Email);
        attempts.EnsureAllowed(key, MaxRequests);
        attempts.Count(key);
        inbox.Enqueue(input.Email);
        return Task.FromResult(new RequestPasswordResetOutput());
    }

    private static string KeyFor(string email) => $"reset:{email.Trim().ToLowerInvariant()}";
}

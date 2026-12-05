using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Emailing;

public sealed record SendTestEmailInput;

public sealed record SendTestEmailOutput(string Recipient);

/// <summary>Sends a short test message to the signed-in user's own address, to prove the SMTP settings work.</summary>
public class SendTestEmail(IUnitOfWork uow, ICurrentUser currentUser, IEmailSender sender)
    : IUseCase<SendTestEmailInput, SendTestEmailOutput>
{
    private static readonly EmailTemplate Template = new(
        "Bloom test email",
        "<p>Hi {{name}},</p><p>This is a test email from Bloom. If you can read it, email is set up correctly.</p>",
        "Hi {{name}},\n\nThis is a test email from Bloom. If you can read it, email is set up correctly.\n");

    public async Task<SendTestEmailOutput> Execute(SendTestEmailInput input, CancellationToken ct = default)
    {
        if (!sender.IsConfigured)
            throw new EmailNotConfiguredException("Email isn't set up on this Bloom instance. Ask the host to configure an SMTP server.");

        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");

        var name = string.IsNullOrWhiteSpace(user.Value.FirstName) ? user.Value.Username.Value : user.Value.FirstName;
        var message = Template.Render(user.Value.Email.Value, new Dictionary<string, string> { ["name"] = name }, name);

        if (!await sender.Send(message, ct))
            throw new EmailNotConfiguredException("Email isn't set up on this Bloom instance. Ask the host to configure an SMTP server.");

        return new SendTestEmailOutput(message.To);
    }
}

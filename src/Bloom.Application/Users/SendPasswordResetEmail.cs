using Bloom.Application.Contracts.Ports;
using Bloom.Application.Emailing;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Users;

public sealed record SendPasswordResetEmailInput(string Email);

public sealed record SendPasswordResetEmailOutput(bool Sent);

/// <summary>Mails a reset link to an address that has an account; does nothing for one that hasn't.</summary>
public class SendPasswordResetEmail(
    IUseCase<CreatePasswordResetInput, CreatePasswordResetOutput> createReset,
    IEmailSender sender,
    IAppLinks links
) : IUseCase<SendPasswordResetEmailInput, SendPasswordResetEmailOutput>
{
    private static readonly EmailTemplate Template = new(
        "Reset your Bloom password",
        "<p>Hi {{name}},</p><p>Someone asked to reset your Bloom password. The link works once, for an hour.</p>"
        + "<p><a href=\"{{link}}\">Choose a new password</a></p>"
        + "<p>Wasn't it you? Then you can ignore this email: your password stays the same.</p>",
        "Hi {{name}},\n\nSomeone asked to reset your Bloom password. The link works once, for an hour.\n\n{{link}}\n\n"
        + "Wasn't it you? Then you can ignore this email: your password stays the same.\n");

    public async Task<SendPasswordResetEmailOutput> Execute(SendPasswordResetEmailInput input, CancellationToken ct = default)
    {
        CreatePasswordResetOutput reset;
        try
        {
            reset = await createReset.Execute(new CreatePasswordResetInput(input.Email), ct);
        }
        catch (Exception ex) when (ex is UserNotFoundException or ArgumentException)
        {
            return new SendPasswordResetEmailOutput(false);
        }

        if (links.PasswordReset(reset.Secret) is not { } link)
            return new SendPasswordResetEmailOutput(false);

        var values = new Dictionary<string, string> { ["name"] = reset.Name, ["link"] = link };
        return new SendPasswordResetEmailOutput(await sender.Send(Template.Render(reset.Email, values, reset.Name), ct));
    }
}

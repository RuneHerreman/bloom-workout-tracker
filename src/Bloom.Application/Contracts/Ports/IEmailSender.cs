namespace Bloom.Application.Contracts.Ports;

/// <summary>One email, ready to send. Both bodies are required: HTML for mail clients, text for the rest.</summary>
public sealed record EmailMessage(
    string To,
    string Subject,
    string HtmlBody,
    string TextBody,
    string? ToName = null
);

/// <summary>
/// Sends email through whatever the host configured (SMTP today). Everything that wants to mail somebody depends
/// on this port only.
/// </summary>
public interface IEmailSender
{
    /// <summary>Whether this instance can deliver mail at all. Features can use it to hide or explain themselves.</summary>
    bool IsConfigured { get; }

    /// <summary>
    /// Delivers <paramref name="message"/>. When email is not configured it logs a warning and returns false
    /// instead of throwing, so a missing SMTP server never fails the request that triggered the mail.
    /// A configured server that fails throws <see cref="Bloom.Shared.Exceptions.EmailDeliveryException"/>.
    /// </summary>
    /// <returns>True when the message was handed to the mail server, false when it was skipped.</returns>
    Task<bool> Send(EmailMessage message, CancellationToken ct = default);
}

using Bloom.Application.Contracts.Ports;
using Bloom.Shared.Exceptions;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using MimeKit;

namespace Bloom.Infrastructure.Emailing;

/// <summary>
/// <see cref="IEmailSender"/> over SMTP (MailKit). Without a configured server it logs a warning and skips, so a
/// missing mail setup never fails the request that wanted to send.
/// </summary>
public sealed class SmtpEmailSender(IOptions<EmailOptions> options, ILogger<SmtpEmailSender> logger) : IEmailSender
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    public bool IsConfigured => options.Value.IsConfigured;

    public async Task<bool> Send(EmailMessage message, CancellationToken ct = default)
    {
        var settings = options.Value;
        if (!settings.IsConfigured)
        {
            logger.LogWarning("Email is not configured (Email:Host / Email:FromAddress); skipping \"{Subject}\"", message.Subject);
            return false;
        }

        var mime = BuildMessage(settings, message);

        try
        {
            using var client = new SmtpClient { Timeout = (int)Timeout.TotalMilliseconds };
            await client.ConnectAsync(settings.Host, settings.Port, ToSecureSocketOptions(settings.Tls), ct);
            if (!string.IsNullOrEmpty(settings.Username))
                await client.AuthenticateAsync(settings.Username, settings.Password, ct);
            await client.SendAsync(mime, ct);
            await client.DisconnectAsync(true, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Sending \"{Subject}\" through {Host}:{Port} failed", message.Subject, settings.Host, settings.Port);
            throw new EmailDeliveryException("The mail server didn't accept the email. Check the SMTP settings and the server log.", ex);
        }

        logger.LogInformation("Sent email \"{Subject}\"", message.Subject);
        return true;
    }

    public static MimeMessage BuildMessage(EmailOptions settings, EmailMessage message)
    {
        var mime = new MimeMessage();
        mime.From.Add(new MailboxAddress(settings.FromName, settings.FromAddress));
        mime.To.Add(new MailboxAddress(message.ToName ?? string.Empty, message.To));
        mime.Subject = message.Subject;
        mime.Body = new BodyBuilder { HtmlBody = message.HtmlBody, TextBody = message.TextBody }.ToMessageBody();
        return mime;
    }

    private static SecureSocketOptions ToSecureSocketOptions(SmtpTlsMode mode) => mode switch
    {
        SmtpTlsMode.None => SecureSocketOptions.None,
        SmtpTlsMode.SslOnConnect => SecureSocketOptions.SslOnConnect,
        _ => SecureSocketOptions.StartTls,
    };
}

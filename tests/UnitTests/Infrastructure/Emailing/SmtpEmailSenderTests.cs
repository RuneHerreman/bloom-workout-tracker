using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Emailing;
using Microsoft.Extensions.Options;

namespace UnitTests.Infrastructure.Emailing;

public sealed class SmtpEmailSenderTests
{
    private static readonly EmailMessage Message = new("alice@example.com", "Hello", "<p>Hi</p>", "Hi", "Alice");

    [Fact]
    public async Task Without_smtp_settings_it_logs_a_warning_and_skips_without_throwing()
    {
        var logger = new TestLogger<SmtpEmailSender>();
        var sender = new SmtpEmailSender(Options.Create(new EmailOptions()), logger);

        var sent = await sender.Send(Message);

        Assert.False(sender.IsConfigured);
        Assert.False(sent);
        Assert.Contains(logger.LoggedMessages, m => m.Contains("not configured") && m.Contains("Hello"));
    }

    [Theory]
    [InlineData("", "bloom@example.com")]
    [InlineData("smtp.example.com", "")]
    public void Needs_both_a_host_and_a_from_address(string host, string from) =>
        Assert.False(new EmailOptions { Host = host, FromAddress = from }.IsConfigured);

    [Fact]
    public void A_host_and_a_from_address_is_enough()
    {
        var options = new EmailOptions { Host = "smtp.example.com", FromAddress = "bloom@example.com" };

        Assert.True(options.IsConfigured);
        Assert.True(new SmtpEmailSender(Options.Create(options), new TestLogger<SmtpEmailSender>()).IsConfigured);
    }

    [Fact]
    public void The_mime_message_carries_both_bodies_and_the_configured_sender()
    {
        var options = new EmailOptions { Host = "h", FromAddress = "bloom@example.com", FromName = "Bloom" };

        var mime = SmtpEmailSender.BuildMessage(options, Message);

        Assert.Equal("Hello", mime.Subject);
        Assert.Equal("bloom@example.com", mime.From.Mailboxes.Single().Address);
        Assert.Equal("alice@example.com", mime.To.Mailboxes.Single().Address);
        Assert.Equal("<p>Hi</p>", mime.HtmlBody);
        Assert.Equal("Hi", mime.TextBody);
    }
}

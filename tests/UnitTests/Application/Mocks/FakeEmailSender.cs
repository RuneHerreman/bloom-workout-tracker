using Bloom.Application.Contracts.Ports;

namespace UnitTests.Application.Mocks;

/// <summary>Collects what would have been mailed. <see cref="IsConfigured"/> false behaves like an instance without SMTP.</summary>
public sealed class FakeEmailSender(bool configured = true) : IEmailSender
{
    private readonly List<EmailMessage> _sent = [];

    public bool IsConfigured { get; } = configured;

    public IReadOnlyList<EmailMessage> Sent => _sent;

    public Task<bool> Send(EmailMessage message, CancellationToken ct = default)
    {
        if (!IsConfigured) return Task.FromResult(false);
        _sent.Add(message);
        return Task.FromResult(true);
    }
}

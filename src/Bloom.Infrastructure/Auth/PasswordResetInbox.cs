using System.Threading.Channels;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.Auth;

/// <summary>In-memory <see cref="IPasswordResetInbox"/>. A restart loses what's waiting; people can ask again.</summary>
public sealed class PasswordResetInbox : IPasswordResetInbox
{
    private readonly Channel<string> _emails = Channel.CreateBounded<string>(
        new BoundedChannelOptions(1000) { SingleReader = true, FullMode = BoundedChannelFullMode.DropWrite });

    public void Enqueue(string email) => _emails.Writer.TryWrite(email);

    public IAsyncEnumerable<string> ReadAll(CancellationToken ct) => _emails.Reader.ReadAllAsync(ct);
}

/// <summary>Mails the reset links people asked for, each in its own DI scope.</summary>
public sealed class PasswordResetProcessor(
    PasswordResetInbox inbox,
    IServiceScopeFactory scopes,
    ILogger<PasswordResetProcessor> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var email in inbox.ReadAll(stoppingToken))
                await Process(email, stoppingToken);
        }
        catch (OperationCanceledException)
        {
            // Shutting down.
        }
    }

    private async Task Process(string email, CancellationToken ct)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var useCase = scope.ServiceProvider.GetRequiredService<IUseCase<SendPasswordResetEmailInput, SendPasswordResetEmailOutput>>();
            await useCase.Execute(new SendPasswordResetEmailInput(email), ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // One failed email must not stop the others.
            logger.LogError(ex, "Sending a password reset email failed");
        }
    }
}

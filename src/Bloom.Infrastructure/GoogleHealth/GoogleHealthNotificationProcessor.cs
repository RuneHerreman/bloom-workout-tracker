using Bloom.Application.Contracts.Ports;
using Bloom.Application.GoogleHealth;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.GoogleHealth;

/// <summary>Drains <see cref="GoogleHealthNotificationInbox"/> and runs each notification through its use case in its own scope.</summary>
public sealed class GoogleHealthNotificationProcessor(
    GoogleHealthNotificationInbox inbox,
    IServiceScopeFactory scopes,
    ILogger<GoogleHealthNotificationProcessor> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            GoogleHealthNotification n;
            try
            {
                n = await inbox.Dequeue(stoppingToken);
            }
            catch (OperationCanceledException)
            {
                return;
            }

            try
            {
                await Process(n, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                // One bad notification must not stop the loop; the daily sync catches up.
                logger.LogError(ex, "Failed to process Google Health {DataType} notification", n.DataType);
            }
        }
    }

    public async Task Process(GoogleHealthNotification n, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var useCase = scope.ServiceProvider.GetRequiredService<IUseCase<HandleGoogleHealthNotificationInput, HandleGoogleHealthNotificationOutput>>();
        var output = await useCase.Execute(new HandleGoogleHealthNotificationInput(n), ct);
        logger.LogInformation("Google Health {DataType} {Operation} notification handled: {Outcome}", n.DataType, n.Operation, output.Outcome);
    }
}

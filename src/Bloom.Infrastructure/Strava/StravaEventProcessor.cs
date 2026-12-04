using Bloom.Application.Contracts.Ports;
using Bloom.Application.Strava;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.Strava;

/// <summary>Drains <see cref="StravaEventInbox"/> and runs each event through its use case in its own DI scope.</summary>
public sealed class StravaEventProcessor(
    StravaEventInbox queue,
    IServiceScopeFactory scopes,
    ILogger<StravaEventProcessor> logger
) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            StravaWebhookEvent webhookEvent;
            try
            {
                webhookEvent = await queue.Dequeue(stoppingToken);
            }
            catch (OperationCanceledException)
            {
                return;
            }

            try
            {
                await Process(webhookEvent, stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                // One bad event must not stop the loop. Nothing retries it; the on-load sync catches up.
                logger.LogError(ex, "Failed to process Strava {ObjectType} event for object {ObjectId}", webhookEvent.ObjectType, webhookEvent.ObjectId);
            }
        }
    }

    public async Task Process(StravaWebhookEvent e, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var sp = scope.ServiceProvider;

        if (e.ObjectType.Equals("activity", StringComparison.OrdinalIgnoreCase))
        {
            if (!StravaEventAspects.TryParse(e.AspectType, out var aspect))
            {
                logger.LogWarning("Ignoring Strava activity event with unknown aspect {Aspect}", e.AspectType);
                return;
            }

            var useCase = sp.GetRequiredService<IUseCase<HandleStravaActivityEventInput, HandleStravaActivityEventOutput>>();
            var output = await useCase.Execute(new HandleStravaActivityEventInput(e.SubscriptionId, e.OwnerId, e.ObjectId, aspect), ct);
            logger.LogInformation("Strava activity {ActivityId} {Aspect} event handled: {Outcome}", e.ObjectId, aspect, output.Outcome);
        }
        else if (e.ObjectType.Equals("athlete", StringComparison.OrdinalIgnoreCase)
                 && e.AspectType.Equals("update", StringComparison.OrdinalIgnoreCase)
                 && e.Authorized == false)
        {
            var useCase = sp.GetRequiredService<IUseCase<HandleStravaDeauthorizationInput, HandleStravaDeauthorizationOutput>>();
            await useCase.Execute(new HandleStravaDeauthorizationInput(e.SubscriptionId, e.OwnerId), ct);
        }
        else
        {
            logger.LogDebug("Ignoring Strava {ObjectType} {Aspect} event", e.ObjectType, e.AspectType);
        }
    }
}

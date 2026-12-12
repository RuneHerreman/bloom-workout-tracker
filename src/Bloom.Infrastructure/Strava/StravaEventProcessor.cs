using System.Globalization;
using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.Strava;

/// <summary>
/// Drains <see cref="StravaEventInbox"/>: checks each event came from our subscription, translates it into the
/// source-agnostic activity use cases and runs them in their own DI scope.
/// </summary>
public sealed class StravaEventProcessor(
    StravaEventInbox queue,
    StravaWebhookState webhookState,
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
                // One bad event must not stop the loop. Nothing retries it; the auto-sync catches up.
                logger.LogError(ex, "Failed to process Strava {ObjectType} event for object {ObjectId}", webhookEvent.ObjectType, webhookEvent.ObjectId);
            }
        }
    }

    public async Task Process(StravaWebhookEvent e, CancellationToken ct)
    {
        // Events are unsigned; one that doesn't carry our subscription id isn't from Strava (or not for us).
        if (webhookState.SubscriptionId is not { } ours || ours != e.SubscriptionId)
        {
            logger.LogWarning("Ignoring Strava {ObjectType} event for {ObjectId}: unknown subscription {SubscriptionId}", e.ObjectType, e.ObjectId, e.SubscriptionId);
            return;
        }

        await using var scope = scopes.CreateAsyncScope();
        var sp = scope.ServiceProvider;
        var account = e.OwnerId.ToString(CultureInfo.InvariantCulture);

        if (e.ObjectType.Equals("activity", StringComparison.OrdinalIgnoreCase))
        {
            if (ChangeOf(e.AspectType) is not { } change)
            {
                logger.LogWarning("Ignoring Strava activity event with unknown aspect {Aspect}", e.AspectType);
                return;
            }

            var useCase = sp.GetRequiredService<IUseCase<HandleActivityEventInput, HandleActivityEventOutput>>();
            var output = await useCase.Execute(new HandleActivityEventInput(
                StravaActivitySource.SourceName, account, e.ObjectId.ToString(CultureInfo.InvariantCulture), change), ct);
            logger.LogInformation("Strava activity {ActivityId} {Aspect} event handled: {Outcome}", e.ObjectId, change, output.Outcome);
        }
        else if (e.ObjectType.Equals("athlete", StringComparison.OrdinalIgnoreCase)
                 && e.AspectType.Equals("update", StringComparison.OrdinalIgnoreCase)
                 && e.Authorized == false)
        {
            var useCase = sp.GetRequiredService<IUseCase<HandleActivitySourceDeauthorizationInput, HandleActivitySourceDeauthorizationOutput>>();
            await useCase.Execute(new HandleActivitySourceDeauthorizationInput(StravaActivitySource.SourceName, account), ct);
        }
        else
        {
            logger.LogDebug("Ignoring Strava {ObjectType} {Aspect} event", e.ObjectType, e.AspectType);
        }
    }

    private static ActivityChange? ChangeOf(string aspect) => aspect.ToLowerInvariant() switch
    {
        "create" => ActivityChange.Created,
        "update" => ActivityChange.Updated,
        "delete" => ActivityChange.Deleted,
        _ => null,
    };
}

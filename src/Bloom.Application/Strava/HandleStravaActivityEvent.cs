using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Strava;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Strava;

public sealed record HandleStravaActivityEventInput(long SubscriptionId, long OwnerId, long ActivityId, StravaEventAspect Aspect);

public enum StravaEventOutcome
{
    /// <summary>Unknown subscription or athlete: nothing was done.</summary>
    Ignored,
    Imported,
    Updated,
    Deleted,
    /// <summary>Nothing to do: the activity is gone from Strava, or there was no workout to delete.</summary>
    NothingToDo,
}

public sealed record HandleStravaActivityEventOutput(StravaEventOutcome Outcome);

/// <summary>
/// Applies a Strava activity webhook event. Events are unsigned, so the payload is never trusted for content:
/// the activity is always re-fetched from the API.
/// </summary>
public class HandleStravaActivityEvent(
    IUnitOfWork uow,
    IStravaWebhookState webhookState,
    StravaImportService importService,
    IStravaClient stravaClient,
    ILogger<HandleStravaActivityEvent> logger
) : IUseCase<HandleStravaActivityEventInput, HandleStravaActivityEventOutput>
{
    public async Task<HandleStravaActivityEventOutput> Execute(HandleStravaActivityEventInput input, CancellationToken ct = default)
    {
        if (webhookState.SubscriptionId != input.SubscriptionId)
        {
            logger.LogWarning("Ignoring Strava event for activity {ActivityId}: unknown subscription {SubscriptionId}", input.ActivityId, input.SubscriptionId);
            return new HandleStravaActivityEventOutput(StravaEventOutcome.Ignored);
        }

        var connRepo = uow.Repo<IStravaConnectionRepository>();
        var connection = await connRepo.ByStravaAthleteId(input.OwnerId, ct);
        if (!connection.HasValue)
        {
            logger.LogWarning("Ignoring Strava event for activity {ActivityId}: unknown athlete {AthleteId}", input.ActivityId, input.OwnerId);
            return new HandleStravaActivityEventOutput(StravaEventOutcome.Ignored);
        }

        var conn = connection.Value;
        var externalId = StravaActivityMapper.ExternalId(input.ActivityId);
        var logRepo = uow.Repo<ILoggedWorkoutRepository>();

        if (input.Aspect == StravaEventAspect.Delete)
        {
            var existing = await logRepo.ByExternalId(conn.UserId, externalId, ct);
            if (!existing.HasValue) return new HandleStravaActivityEventOutput(StravaEventOutcome.NothingToDo);

            await logRepo.Remove(existing.Value);
            await uow.Do(ct);
            logger.LogInformation("Deleted workout for removed Strava activity {ActivityId}", input.ActivityId);
            return new HandleStravaActivityEventOutput(StravaEventOutcome.Deleted);
        }

        var token = await importService.EnsureValidToken(conn, connRepo, uow, ct);
        var activity = await stravaClient.GetActivity(token, input.ActivityId, ct);
        if (activity is null)
        {
            logger.LogInformation("Strava activity {ActivityId} is not available (deleted or not visible); skipping", input.ActivityId);
            return new HandleStravaActivityEventOutput(StravaEventOutcome.NothingToDo);
        }

        var result = await importService.Upsert(token, activity, conn.UserId, uow, ct);
        return new HandleStravaActivityEventOutput(result switch
        {
            UpsertResult.Created => StravaEventOutcome.Imported,
            UpsertResult.Updated => StravaEventOutcome.Updated,
            _ => StravaEventOutcome.NothingToDo,
        });
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

public enum ActivityChange
{
    Created,
    Updated,
    Deleted,
}

/// <param name="ExternalAccountId">Whose activity it is, as the source names the account.</param>
public sealed record HandleActivityEventInput(string Source, string ExternalAccountId, string ActivityId, ActivityChange Change);

public enum ActivityEventOutcome
{
    /// <summary>Unknown account, or the person has Cardio &amp; routes off: nothing was done.</summary>
    Ignored,
    Imported,
    Updated,
    Deleted,
    /// <summary>Nothing to do: the activity is gone from the source, or there was no workout to delete.</summary>
    NothingToDo,
    /// <summary>The person's rules want to see it first: it waits in the inbox.</summary>
    Queued,
}

public sealed record HandleActivityEventOutput(ActivityEventOutcome Outcome);

/// <summary>
/// A source told Bloom an activity changed (a webhook). The adapter has checked the event came from our subscription,
/// but its payload is never trusted for content: the activity is always re-fetched.
/// </summary>
public class HandleActivityEvent(
    IUnitOfWork uow,
    IEnumerable<IActivitySource> sources,
    ActivityImporter importer,
    ILogger<HandleActivityEvent> logger
) : IUseCase<HandleActivityEventInput, HandleActivityEventOutput>
{
    public async Task<HandleActivityEventOutput> Execute(HandleActivityEventInput input, CancellationToken ct = default)
    {
        var source = sources.Named(input.Source);
        var connection = await uow.Repo<IActivitySourceConnectionRepository>().ByExternalAccount(input.Source, input.ExternalAccountId, ct);
        if (!connection.HasValue)
        {
            logger.LogWarning("Ignoring {Source} event for activity {ActivityId}: unknown account {AccountId}", input.Source, input.ActivityId, input.ExternalAccountId);
            return new HandleActivityEventOutput(ActivityEventOutcome.Ignored);
        }

        var conn = connection.Value;
        if (!await ActivitySourceLookup.Enabled(source, uow, conn.UserId))
            return new HandleActivityEventOutput(ActivityEventOutcome.Ignored);

        if (input.Change == ActivityChange.Deleted)
        {
            var logRepo = uow.Repo<ILoggedWorkoutRepository>();
            var existing = await logRepo.ByExternalId(conn.UserId, ActivityWorkoutMapper.ExternalId(input.Source, input.ActivityId), ct);
            if (!existing.HasValue) return new HandleActivityEventOutput(ActivityEventOutcome.NothingToDo);

            // An event isn't signed, and a deleted workout is gone: the source has to say so itself. No answer deletes nothing either.
            var access = await importer.EnsureValidToken(source, conn, uow, ct);
            if (await source.GetActivity(access, input.ActivityId, ct) is not null)
            {
                logger.LogWarning("Ignoring the deletion of {Source} activity {ActivityId}: the source still has it", input.Source, input.ActivityId);
                return new HandleActivityEventOutput(ActivityEventOutcome.NothingToDo);
            }

            await logRepo.Remove(existing.Value);
            await uow.Do(ct);
            logger.LogInformation("Deleted workout for removed {Source} activity {ActivityId}", input.Source, input.ActivityId);
            return new HandleActivityEventOutput(ActivityEventOutcome.Deleted);
        }

        // Not fetched at all: nothing new is asked for. What was logged before still follows its edits.
        if (conn.InboxMode == InboxMode.Off
            && !(await uow.Repo<ILoggedWorkoutRepository>().ByExternalId(conn.UserId, ActivityWorkoutMapper.ExternalId(input.Source, input.ActivityId), ct)).HasValue)
            return new HandleActivityEventOutput(ActivityEventOutcome.Ignored);

        var token = await importer.EnsureValidToken(source, conn, uow, ct);
        var activity = await source.GetActivity(token, input.ActivityId, ct);
        if (activity is null)
        {
            logger.LogInformation("{Source} activity {ActivityId} is not available (deleted or not visible); skipping", input.Source, input.ActivityId);
            return new HandleActivityEventOutput(ActivityEventOutcome.NothingToDo);
        }

        // A new activity goes through the same inbox rules as a sync. One the inbox already has stays as it is there:
        // waiting, or dismissed for good.
        var logged = await uow.Repo<ILoggedWorkoutRepository>().ByExternalId(conn.UserId, ActivityWorkoutMapper.ExternalId(input.Source, activity.Id), ct);
        var kind = WorkoutKind.Workout;
        if (!logged.HasValue)
        {
            if ((await uow.Repo<IInboxActivityRepository>().KnownIds(conn.UserId, input.Source, [activity.Id], ct)).Count > 0)
                return new HandleActivityEventOutput(ActivityEventOutcome.NothingToDo);
            if (await ActivityImporter.LogsAs(source, activity, conn, uow, ct) is not { } allowed)
            {
                await uow.Do(ct);
                return new HandleActivityEventOutput(ActivityEventOutcome.Queued);
            }
            kind = allowed;
        }

        var result = await importer.Upsert(source, token, activity, conn.UserId, uow, ct, kind);
        return new HandleActivityEventOutput(result switch
        {
            UpsertResult.Created => ActivityEventOutcome.Imported,
            UpsertResult.Updated => ActivityEventOutcome.Updated,
            _ => ActivityEventOutcome.NothingToDo,
        });
    }
}

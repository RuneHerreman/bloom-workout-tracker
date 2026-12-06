using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Strava;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Strava;

public record ImportLoopResult(int Imported, DateTime? LatestActivityAt);

public enum UpsertResult
{
    Created,
    Updated,
    /// <summary>The activity has no workout representation (unsupported or invalid).</summary>
    Skipped,
}

public class StravaImportService(
    IStravaClient stravaClient,
    IStravaActivityMapper mapper,
    ILogger<StravaImportService> logger,
    WorkoutRouteSync routes
)
{
    public async Task<string> EnsureValidToken(
        StravaConnection conn,
        IStravaConnectionRepository connRepo,
        IUnitOfWork uow,
        CancellationToken ct)
    {
        if (!conn.IsExpired()) return conn.AccessToken;

        logger.LogInformation("Refreshing Strava token for athlete {AthleteId}", conn.StravaAthleteId);
        var refreshed = await stravaClient.TryRefreshToken(conn.RefreshToken, ct)
            ?? throw new InvalidOperationException("Failed to refresh Strava token");

        conn.UpdateTokens(refreshed.AccessToken, refreshed.RefreshToken, refreshed.ExpiresAt);
        await connRepo.Save(conn);
        await uow.Do(ct);
        return conn.AccessToken;
    }

    public async Task<ImportLoopResult> ImportLoop(
        string token,
        long? afterUnix,
        UserId userId,
        IUnitOfWork uow,
        CancellationToken ct)
    {
        var logRepo = uow.Repo<ILoggedWorkoutRepository>();
        var imported = 0;
        var page = 1;
        DateTime? latestActivityAt = null;

        while (true)
        {
            ct.ThrowIfCancellationRequested();
            var activities = await stravaClient.GetActivities(token, page, 100, afterUnix, ct);
            if (activities.Count == 0) break;

            var pageExternalIds = activities.Select(a => StravaActivityMapper.ExternalId(a.Id)).ToList();
            var existingIds = await logRepo.GetExistingExternalIds(userId, pageExternalIds, ct);

            var pageMax = activities.Max(a => a.StartDate);
            if (latestActivityAt is null || pageMax > latestActivityAt.Value)
                latestActivityAt = pageMax;

            var logsThisPage = new List<LoggedWorkout>();
            foreach (var activity in activities)
            {
                ct.ThrowIfCancellationRequested();

                var externalId = StravaActivityMapper.ExternalId(activity.Id);
                if (existingIds.Contains(externalId)) continue;

                // The activity list omits perceived_exertion; only the detailed activity has it. That's one extra
                // API call per activity, so only for incremental syncs: a full-history import would burn through
                // Strava's rate limit (100 requests / 15 min) for a field most old activities don't have.
                var detailed = activity;
                if (activity.PerceivedExertion is null && afterUnix is not null)
                {
                    try { detailed = await stravaClient.GetActivity(token, activity.Id, ct) ?? activity; }
                    catch (Exception ex) { logger.LogWarning(ex, "Could not fetch details for activity {ActivityId}", activity.Id); }
                }

                var mapped = await MapActivity(token, detailed, ct);
                if (mapped is null) continue;
                var (workoutInput, exercises) = mapped.Value;

                var log = LoggedWorkout.Create(userId, workoutInput.Name, exercises, workoutInput.Note, workoutInput.LoggedAt, workoutInput.ExternalId,
                    ToSessionRpe(workoutInput));
                logsThisPage.Add(log);
                imported++;
            }

            foreach (var log in logsThisPage)
            {
                await logRepo.Save(log);
                await routes.Sync(uow, log, ct);
            }

            if (logsThisPage.Count > 0)
                await uow.Do(ct);

            if (activities.Count < 100) break;
            page++;
        }

        return new ImportLoopResult(imported, latestActivityAt);
    }

    /// <summary>
    /// Imports one activity, or refreshes the workout already imported for it (matched by external id),
    /// so repeated or out-of-order webhook events never create duplicates.
    /// </summary>
    public async Task<UpsertResult> Upsert(
        string token,
        StravaActivityResult activity,
        UserId userId,
        IUnitOfWork uow,
        CancellationToken ct)
    {
        var mapped = await MapActivity(token, activity, ct);
        if (mapped is null) return UpsertResult.Skipped;
        var (workoutInput, exercises) = mapped.Value;

        var logRepo = uow.Repo<ILoggedWorkoutRepository>();
        var externalId = workoutInput.ExternalId ?? StravaActivityMapper.ExternalId(activity.Id);
        var existing = await logRepo.ByExternalId(userId, externalId, ct);

        UpsertResult result;
        if (existing.HasValue)
        {
            existing.Value.Update(workoutInput.Name, workoutInput.Note, workoutInput.LoggedAt ?? existing.Value.LoggedAt, exercises,
                ToSessionRpe(workoutInput) ?? existing.Value.SessionRpe);
            await logRepo.Save(existing.Value);
            await routes.Sync(uow, existing.Value, ct);
            result = UpsertResult.Updated;
        }
        else
        {
            var log = LoggedWorkout.Create(userId, workoutInput.Name, exercises, workoutInput.Note, workoutInput.LoggedAt, externalId,
                ToSessionRpe(workoutInput));
            await logRepo.Save(log);
            await routes.Sync(uow, log, ct);
            result = UpsertResult.Created;
        }

        await uow.Do(ct);
        return result;
    }

    private async Task<(CreateLoggedWorkoutInput Input, List<LoggedExercise> Exercises)?> MapActivity(
        string token,
        StravaActivityResult activity,
        CancellationToken ct)
    {
        StravaActivityStreamsResult? streams = null;
        if (activity.Distance > 0)
        {
            try { streams = await stravaClient.GetActivityStreams(token, activity.Id, ct); }
            catch (Exception ex) { logger.LogWarning(ex, "Could not fetch streams for activity {ActivityId}", activity.Id); }
        }

        var workoutInput = await mapper.Map(activity, streams, ct);
        if (workoutInput is null) return null;

        try
        {
            return (workoutInput, workoutInput.Exercises.Select(e => e.ToLoggedExercise()).ToList());
        }
        catch (ArgumentException ex)
        {
            logger.LogWarning(ex, "Skipping Strava activity {ActivityId} due to invalid workout input.", activity.Id);
            return null;
        }
    }

    private static SessionRpe? ToSessionRpe(CreateLoggedWorkoutInput input) =>
        input.SessionRpe.HasValue ? SessionRpe.Create(input.SessionRpe.Value) : null;
}

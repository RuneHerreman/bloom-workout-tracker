using System.Collections.Concurrent;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

public enum UpsertResult
{
    Created,
    Updated,
    /// <summary>The activity has no workout representation (unsupported or invalid).</summary>
    Skipped,
}

/// <summary>
/// Brings activities from any <see cref="IActivitySource"/> into Bloom as logged workouts (cardio, with their route).
/// Safe to repeat and to interrupt: workouts are matched by external id and saved a page at a time.
/// </summary>
public class ActivityImporter(
    ActivityWorkoutMapper mapper,
    WorkoutRouteSync routes,
    ILogger<ActivityImporter> logger
)
{
    public async Task<string> EnsureValidToken(IActivitySource source, ActivitySourceConnection conn, IUnitOfWork uow, CancellationToken ct)
    {
        if (!conn.IsExpired()) return conn.AccessToken;

        logger.LogInformation("Refreshing {Source} token for user {UserId}", source.Name, conn.UserId);
        var refreshed = await source.TryRefreshToken(conn.RefreshToken, ct)
            ?? throw new InvalidOperationException($"Failed to refresh the {source.Name} token");

        conn.UpdateTokens(refreshed.AccessToken, refreshed.RefreshToken, refreshed.ExpiresAt);
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
        return conn.AccessToken;
    }

    /// <summary>Imports what is new since the last sync and moves the connection's cursor on. Returns how many were imported.</summary>
    public async Task<int> CatchUp(IActivitySource source, ActivitySourceConnection conn, IUnitOfWork uow, CancellationToken ct)
    {
        var token = await EnsureValidToken(source, conn, uow, ct);
        var (imported, newest) = await Import(source, token, conn.SyncedThrough, conn.UserId, uow, ct);

        conn.MarkSynced(DateTime.UtcNow, newest);
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
        return imported;
    }

    /// <summary>Imports every activity after <paramref name="since"/> (all when null) that isn't in Bloom yet.</summary>
    public async Task<(int Imported, DateTime? NewestActivityStart)> Import(
        IActivitySource source, string token, DateTime? since, UserId userId, IUnitOfWork uow, CancellationToken ct)
    {
        using var _ = await OneAtATime(source, userId, ct);
        var logRepo = uow.Repo<ILoggedWorkoutRepository>();
        var imported = 0;
        DateTime? newest = null;

        await foreach (var page in source.Activities(token, since, ct))
        {
            if (page.Count == 0) continue;
            var pageNewest = page.Max(a => a.StartedAt);
            if (newest is null || pageNewest > newest) newest = pageNewest;

            var existingIds = await logRepo.GetExistingExternalIds(userId, page.Select(a => ActivityWorkoutMapper.ExternalId(source.Name, a.Id)).ToList(), ct);

            var logs = new List<LoggedWorkout>();
            foreach (var listed in page)
            {
                ct.ThrowIfCancellationRequested();
                if (existingIds.Contains(ActivityWorkoutMapper.ExternalId(source.Name, listed.Id))) continue;

                // A list entry may leave out the rating (Strava's does); the full activity has it. That's one more
                // call per activity, so only on incremental syncs: a full-history import would burn the rate limit.
                var activity = listed;
                if (listed.PerceivedExertion is null && since is not null)
                {
                    try { activity = await source.GetActivity(token, listed.Id, ct) ?? listed; }
                    catch (Exception ex) when (ex is not OperationCanceledException)
                    {
                        logger.LogWarning(ex, "Could not fetch details for {Source} activity {ActivityId}", source.Name, listed.Id);
                    }
                }

                var mapped = await Map(source, token, activity, ct);
                if (mapped is null) continue;
                var (input, exercises) = mapped.Value;
                logs.Add(LoggedWorkout.Create(userId, input.Name, exercises, input.Note, input.LoggedAt, input.ExternalId, ToSessionRpe(input)));
            }

            foreach (var log in logs)
            {
                await logRepo.Save(log);
                await routes.Sync(uow, log, ct);
            }

            if (logs.Count > 0) await uow.Do(ct);
            imported += logs.Count;
        }

        return (imported, newest);
    }

    /// <summary>
    /// Imports one activity, or refreshes the workout already imported for it (matched by external id),
    /// so repeated or out-of-order events never create duplicates.
    /// </summary>
    public async Task<UpsertResult> Upsert(IActivitySource source, string token, SourceActivity activity, UserId userId, IUnitOfWork uow, CancellationToken ct)
    {
        using var _ = await OneAtATime(source, userId, ct);
        var mapped = await Map(source, token, activity, ct);
        if (mapped is null) return UpsertResult.Skipped;
        var (input, exercises) = mapped.Value;

        var logRepo = uow.Repo<ILoggedWorkoutRepository>();
        var externalId = ActivityWorkoutMapper.ExternalId(source.Name, activity.Id);
        var existing = await logRepo.ByExternalId(userId, externalId, ct);

        UpsertResult result;
        if (existing.HasValue)
        {
            existing.Value.Update(input.Name, input.Note, input.LoggedAt ?? existing.Value.LoggedAt, exercises,
                ToSessionRpe(input) ?? existing.Value.SessionRpe);
            await logRepo.Save(existing.Value);
            await routes.Sync(uow, existing.Value, ct);
            result = UpsertResult.Updated;
        }
        else
        {
            var log = LoggedWorkout.Create(userId, input.Name, exercises, input.Note, input.LoggedAt, externalId, ToSessionRpe(input));
            await logRepo.Save(log);
            await routes.Sync(uow, log, ct);
            result = UpsertResult.Created;
        }

        await uow.Do(ct);
        return result;
    }

    private async Task<(CreateLoggedWorkoutInput Input, List<LoggedExercise> Exercises)?> Map(
        IActivitySource source, string token, SourceActivity activity, CancellationToken ct)
    {
        IReadOnlyList<ActivityTrackPoint> track = [];
        if (activity.DistanceMeters > 0)
        {
            try { track = await source.GetTrack(token, activity, ct); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogWarning(ex, "Could not fetch the track of {Source} activity {ActivityId}", source.Name, activity.Id);
            }
        }

        var input = await mapper.Map(source.Name, activity, track, ct);
        if (input is null) return null;

        try
        {
            return (input, input.Exercises.Select(e => e.ToLoggedExercise()).ToList());
        }
        catch (ArgumentException ex)
        {
            logger.LogWarning(ex, "Skipping {Source} activity {ActivityId} due to invalid workout input", source.Name, activity.Id);
            return null;
        }
    }

    private static SessionRpe? ToSessionRpe(CreateLoggedWorkoutInput input) =>
        input.SessionRpe.HasValue ? SessionRpe.Create(input.SessionRpe.Value) : null;

    // shortcut: in-process only; with several API instances the unique (user, external id) index is what stops duplicates.
    private static readonly ConcurrentDictionary<(UserId, string), SemaphoreSlim> Running = new();

    /// <summary>
    /// One import per person and source at a time. The on-load sync, a history import, the auto-sync and webhook events
    /// can overlap; the second waits and then finds the workouts the first saved, instead of saving them again.
    /// </summary>
    private static async Task<IDisposable> OneAtATime(IActivitySource source, UserId userId, CancellationToken ct)
    {
        var gate = Running.GetOrAdd((userId, source.Name), _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        return new Release(gate);
    }

    private sealed class Release(SemaphoreSlim gate) : IDisposable
    {
        public void Dispose() => gate.Release();
    }
}

public static class ActivitySourceLookup
{
    /// <summary>The connector registered under <paramref name="name"/>.</summary>
    public static IActivitySource Named(this IEnumerable<IActivitySource> sources, string name) =>
        sources.FirstOrDefault(s => s.Name == name)
        ?? throw new InvalidOperationException($"No activity source '{name}' is registered");

    /// <summary>Activities are part of the Cardio &amp; routes module: off means nothing is imported in the background.</summary>
    public static async Task<bool> CardioOn(IUnitOfWork uow, UserId userId)
    {
        var user = await uow.Repo<IUserRepository>().ById(userId);
        return user.HasValue && user.Value.Preferences.CardioModule;
    }
}

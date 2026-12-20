using System.Collections.Concurrent;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Routes;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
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
            ?? throw new ActivitySourceAccessRevokedException($"{source.DisplayName} no longer accepts Bloom's access. Connect it again in Profile → Connected apps.");

        conn.UpdateTokens(refreshed.AccessToken, refreshed.RefreshToken, refreshed.ExpiresAt);
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
        return conn.AccessToken;
    }

    /// <summary>Imports what is new since the last sync and moves the connection's cursor on. Returns how many were imported.</summary>
    public async Task<int> CatchUp(IActivitySource source, ActivitySourceConnection conn, IUnitOfWork uow, CancellationToken ct)
    {
        // The person's settings decide whether this source may be read at all: off means no request and no mark.
        if (conn.InboxMode == InboxMode.Off || !await ActivitySourceLookup.Enabled(source, uow, conn.UserId)) return 0;

        var token = await EnsureValidToken(source, conn, uow, ct);
        var (imported, newest) = await Import(source, token, conn.SyncedThrough, conn.UserId, uow, ct, conn);

        conn.MarkSynced(DateTime.UtcNow, newest);
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
        return imported;
    }

    /// <summary>
    /// Imports every activity after <paramref name="since"/> (all when null) that isn't in Bloom yet. With the person's
    /// <paramref name="rules"/> (their connection to the source) an activity is logged when the rules take it and otherwise
    /// waits in the inbox; without them everything is logged. Returns how many arrived (logged or waiting).
    /// </summary>
    public async Task<(int Imported, DateTime? NewestActivityStart)> Import(
        IActivitySource source, string token, DateTime? since, UserId userId, IUnitOfWork uow, CancellationToken ct,
        ActivitySourceConnection? rules = null)
    {
        using var _ = await OneAtATime(source, userId, ct);
        var logRepo = uow.Repo<ILoggedWorkoutRepository>();
        var inboxRepo = uow.Repo<IInboxActivityRepository>();
        var cardioOn = (await uow.Repo<IUserRepository>().ById(userId)) is { HasValue: true } user && user.Value.Preferences.CardioModule;
        var imported = 0;
        DateTime? newest = null;

        await foreach (var page in source.Activities(token, since, ct))
        {
            if (page.Count == 0) continue;
            var pageNewest = page.Max(a => a.StartedAt);
            if (newest is null || pageNewest > newest) newest = pageNewest;

            var existingIds = await logRepo.GetExistingExternalIds(userId, page.Select(a => ActivityWorkoutMapper.ExternalId(source.Name, a.Id)).ToList(), ct);

            var waiting = await inboxRepo.KnownIds(userId, source.Name, page.Select(a => a.Id), ct);

            var logs = new List<LoggedWorkout>();
            var queued = 0;
            foreach (var listed in page)
            {
                ct.ThrowIfCancellationRequested();
                if (existingIds.Contains(ActivityWorkoutMapper.ExternalId(source.Name, listed.Id)) || waiting.Contains(listed.Id)) continue;
                // Cardio kinds belong to the Cardio module, whichever source they come from.
                if (!cardioOn && CardioCategories.Contains(listed.Category ?? string.Empty)) continue;

                if (rules is not null && await WaitsInInbox(source, listed, rules, uow, ct))
                {
                    queued++;
                    continue;
                }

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
                var (input, exercises, track) = mapped.Value;
                var log = LoggedWorkout.Create(userId, input.Name, exercises, input.Note, input.LoggedAt, input.ExternalId, ToSessionRpe(input));
                if (activity.HasTrack) log.AttachActivity(Recording(source, activity, track));
                logs.Add(log);
            }

            foreach (var log in logs)
            {
                await logRepo.Save(log);
                await routes.Sync(uow, log, ct);
            }

            if (logs.Count > 0 || queued > 0) await uow.Do(ct);
            imported += logs.Count + queued;
        }

        return (imported, newest);
    }

    /// <summary>
    /// Puts a new activity in the inbox when the person's rules want to see it first (not one of the kinds or long enough
    /// to log at once, or it overlaps a workout of theirs). False: the rules take it, log it. Saved, not yet committed.
    /// </summary>
    public static async Task<bool> WaitsInInbox(IActivitySource source, SourceActivity activity, ActivitySourceConnection rules, IUnitOfWork uow, CancellationToken ct)
    {
        var item = InboxActivity.Create(rules.UserId, source.Name, activity.Id, activity.Name, activity.Exercise, activity.Category ?? "other", activity.StartedAt,
            activity.ElapsedSeconds, activity.MovingSeconds, activity.DistanceMeters, activity.AvgHeartRate, activity.Kcal, activity.HasTrack);
        if (rules.AutoAccepts(item) && !(rules.InboxReviewOverlaps && (await ActivityInbox.Overlapping(uow, item, ct)).Count > 0)) return false;
        await uow.Repo<IInboxActivityRepository>().Save(item);
        return true;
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
        var (input, exercises, track) = mapped.Value;

        var logRepo = uow.Repo<ILoggedWorkoutRepository>();
        var externalId = ActivityWorkoutMapper.ExternalId(source.Name, activity.Id);
        var existing = await logRepo.ByExternalId(userId, externalId, ct);

        UpsertResult result;
        LoggedWorkout workout;
        if (existing.HasValue)
        {
            workout = existing.Value;
            // A request that failed (or came back empty) never takes away the file the workout has.
            var file = workout.LoggedExercises.Select(e => e.GpxData).FirstOrDefault(g => !string.IsNullOrEmpty(g));
            if (file is not null && input.Exercises[0].GpxData is null)
            {
                input = input with { Exercises = [input.Exercises[0] with { GpxData = file }] };
                exercises = [.. input.Exercises.Select(e => e.ToLoggedExercise())];
            }
            workout.Update(input.Name, input.Note, input.LoggedAt ?? workout.LoggedAt, exercises,
                ToSessionRpe(input) ?? workout.SessionRpe);
            result = UpsertResult.Updated;
        }
        else
        {
            workout = LoggedWorkout.Create(userId, input.Name, exercises, input.Note, input.LoggedAt, externalId, ToSessionRpe(input));
            result = UpsertResult.Created;
        }

        if (activity.HasTrack && (track is not null || workout.Activity is null))
            RecordedTrack.Attach(workout, null, Recording(source, activity, track));
        await logRepo.Save(workout);
        await routes.Sync(uow, workout, ct);

        await uow.Do(ct);
        return result;
    }

    /// <summary>
    /// Asks the source once more for a workout that came from it without a track, and adds the file and recording.
    /// Throws when the request fails, so it is tried again later.
    /// </summary>
    public async Task FillTrack(IActivitySource source, string token, LoggedWorkout workout, IUnitOfWork uow, CancellationToken ct)
    {
        using var _ = await OneAtATime(source, workout.UserId, ct);
        var activityId = workout.Activity is { } a && a.Source == source.Name ? a.ActivityId : workout.ExternalId![(source.Name.Length + 1)..];
        var activity = await source.GetActivity(token, activityId, ct);
        if (activity is null)
        {
            // Gone at the source: remember that there is nothing to get.
            workout.AttachActivity(workout.Activity?.WithTrackChecked()
                ?? RecordedTrack.Recording(source.Name, activityId, workout.LoggedAt, 0, null, null, []));
        }
        else
        {
            var track = activity.HasTrack ? await source.GetTrack(token, activity, ct) : [];
            var input = await mapper.Map(source.Name, activity, track, ct);
            RecordedTrack.Attach(workout, input?.Exercises[0].GpxData, Recording(source, activity, track));
        }

        await uow.Repo<ILoggedWorkoutRepository>().Save(workout);
        await routes.Sync(uow, workout, ct);
        await uow.Do(ct);
    }

    private static WorkoutActivity Recording(IActivitySource source, SourceActivity a, IReadOnlyList<ActivityTrackPoint>? track) =>
        RecordedTrack.Recording(source.Name, a.Id, a.StartedAt, a.ElapsedSeconds, a.AvgHeartRate, a.Kcal, track);

    /// <summary>The track is null when the request for it failed.</summary>
    private async Task<(CreateLoggedWorkoutInput Input, List<LoggedExercise> Exercises, IReadOnlyList<ActivityTrackPoint>? Track)?> Map(
        IActivitySource source, string token, SourceActivity activity, CancellationToken ct)
    {
        IReadOnlyList<ActivityTrackPoint>? track = [];
        if (activity.DistanceMeters > 0)
        {
            try { track = await source.GetTrack(token, activity, ct); }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                track = null;
                logger.LogWarning(ex, "Could not fetch the track of {Source} activity {ActivityId}", source.Name, activity.Id);
            }
        }

        var input = await mapper.Map(source.Name, activity, track ?? [], ct);
        if (input is null) return null;
        if (ActivityInbox.Measured(activity.AvgHeartRate, activity.Kcal) is { } measured)
            input = input with { Note = string.Join("\n", new[] { input.Note, measured }.Where(n => !string.IsNullOrWhiteSpace(n))) };

        try
        {
            return (input, input.Exercises.Select(e => e.ToLoggedExercise()).ToList(), track);
        }
        catch (ArgumentException ex)
        {
            logger.LogWarning(ex, "Skipping {Source} activity {ActivityId} due to invalid workout input", source.Name, activity.Id);
            return null;
        }
    }

    private static SessionRpe? ToSessionRpe(CreateLoggedWorkoutInput input) =>
        input.SessionRpe.HasValue ? SessionRpe.Create(input.SessionRpe.Value) : null;

    private static readonly HashSet<string> CardioCategories = ["running", "cycling", "walking", "swimming"];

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

    /// <summary>Whether the person's settings let the source import: its module is on. Off means nothing is imported in the background.</summary>
    public static async Task<bool> Enabled(IActivitySource source, IUnitOfWork uow, UserId userId)
    {
        var user = await uow.Repo<IUserRepository>().ById(userId);
        return user.HasValue && source.IsEnabledFor(user.Value.Preferences);
    }
}

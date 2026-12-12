using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.GoogleHealth;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.GoogleHealth;

/// <summary>
/// Brings the workouts Google Health recorded into Bloom's activity inbox, where the person accepts or dismisses them,
/// or lets their rules accept the ones they would accept anyway.
/// <list type="bullet">
/// <item>Setting: the connection's exercise mode (default: inbox). <c>Off</c> means no request at all; the Health data module
/// must be on, and the kinds that are cardio (running, cycling, walking, swimming) need the Cardio module too.</item>
/// <item>Re-runnable: each session is keyed by its id at Google, so a decided one never returns and a workout that is
/// already in Bloom (imported before) is not offered again.</item>
/// <item>Rules (mode <c>Auto</c>): a session at least the set minutes long and of a picked kind becomes a workout at once,
/// unless a workout is already logged around that time; that one waits in the inbox for a decision.</item>
/// </list>
/// Never fails the import: Google refusing the request only means no new sessions. Callers save with <c>IUnitOfWork.Do</c>.
/// </summary>
public class ImportGoogleExercises(IGoogleHealthClient client, ActivityInbox inbox, ILogger<ImportGoogleExercises> logger)
{
    public const string Source = "google-health";
    private static readonly HashSet<string> CardioCategories = ["running", "cycling", "walking", "swimming"];

    /// <summary>Sessions that started on local dates [from, end). Returns how many new ones arrived (accepted or waiting).</summary>
    public async Task<int> Run(GoogleHealthConnection conn, string accessToken, DateOnly from, DateOnly end, IUnitOfWork uow, CancellationToken ct)
    {
        if (conn.ExerciseMode == GoogleExerciseMode.Off) return 0;
        var user = await uow.Repo<IUserRepository>().ById(conn.UserId);
        if (!user.HasValue || !user.Value.Preferences.HealthDataModule) return 0;
        var cardio = user.Value.Preferences.CardioModule;

        IReadOnlyList<GoogleExerciseSession> sessions;
        try
        {
            sessions = await client.GetExercises(accessToken, from, end, ct);
        }
        catch (GoogleHealthApiException ex)
        {
            logger.LogWarning("Google Health workouts not imported | User: {UserId} - {Reason}", conn.UserId, ex.Message);
            return 0;
        }

        sessions = [.. sessions.Where(s => cardio || !CardioCategories.Contains(s.Category))];
        if (sessions.Count == 0) return 0;

        var inboxRepo = uow.Repo<IInboxActivityRepository>();
        var known = await inboxRepo.KnownIds(conn.UserId, Source, sessions.Select(s => s.Activity.Id), ct);
        var imported = await uow.Repo<ILoggedWorkoutRepository>()
            .GetExistingExternalIds(conn.UserId, sessions.Select(s => ActivityWorkoutMapper.ExternalId(Source, s.Activity.Id)), ct);

        var added = 0;
        var accepted = 0;
        foreach (var s in sessions.DistinctBy(s => s.Activity.Id).OrderBy(s => s.Activity.StartedAt))
        {
            ct.ThrowIfCancellationRequested();
            var a = s.Activity;
            if (known.Contains(a.Id) || imported.Contains(ActivityWorkoutMapper.ExternalId(Source, a.Id))) continue;

            var item = InboxActivity.Create(conn.UserId, Source, a.Id, a.Name, a.Exercise, s.Category, a.StartedAt,
                a.ElapsedSeconds, a.MovingSeconds, a.DistanceMeters, s.AvgHeartRate, s.Kcal);

            if (conn.AutoAccepts(item) && (await ActivityInbox.Overlapping(uow, item, ct)).Count == 0)
            {
                try
                {
                    await inbox.Accept(uow, item, ct);
                    accepted++;
                }
                catch (InboxActivityConflictException ex)
                {
                    logger.LogWarning("Google Health workout {ActivityId} left in the inbox: {Reason}", a.Id, ex.Message);
                    await inboxRepo.Save(item);
                }
            }
            else await inboxRepo.Save(item);
            added++;
        }

        if (added > 0)
            logger.LogInformation("Google Health workouts | User: {UserId} - New: {New} - Logged by rule: {Accepted}", conn.UserId, added, accepted);
        return added;
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;

namespace Bloom.Application.ActivitySources;

/// <summary>
/// A workout that came from a connected app and is deleted in Bloom: it is remembered as dismissed, because a sync asks the
/// app for the last few days again and would bring it back.
/// </summary>
internal static class DeletedActivities
{
    private const double KmInMile = 1.609344;

    /// <summary>Saved, not yet committed. Whatever didn't come from an app connected now is left alone.</summary>
    public static async Task Remember(IUnitOfWork uow, IEnumerable<LoggedWorkout> deleted, CancellationToken ct)
    {
        var inbox = uow.Repo<IInboxActivityRepository>();
        foreach (var log in deleted)
        {
            // As ActivityWorkoutMapper.ExternalId makes it. Other imports have external ids too, but no connection.
            if (log.ExternalId?.Split(':', 2) is not [var source, var activityId]) continue;
            if (!(await uow.Repo<IActivitySourceConnectionRepository>().ByUserId(log.UserId, source, ct)).HasValue) continue;
            if ((await inbox.KnownIds(log.UserId, source, [activityId], ct)).Count > 0) continue;
            if (log.LoggedExercises.FirstOrDefault() is not { } first) continue;

            var exercise = await uow.Repo<IExerciseRepository>().ById(first.ExerciseId);
            var meters = first.Sets.Sum(s => s.Distance is not { } d ? 0 : (double)d.Value * 1000 * (d.Unit == DistanceUnit.Miles ? KmInMile : 1));
            var item = InboxActivity.Create(log.UserId, source, activityId, log.Name, exercise.HasValue ? exercise.Value.Name.Value : log.Name, "other",
                log.Activity?.StartedAtUtc ?? log.LoggedAt, log.Activity?.ElapsedSeconds ?? 0, log.Activity?.ElapsedSeconds ?? 0, meters,
                log.Activity?.AvgHeartRate, log.Activity?.Kcal, hasTrack: first.GpxData is not null);
            item.Dismiss();
            await inbox.Save(item);
        }
    }
}

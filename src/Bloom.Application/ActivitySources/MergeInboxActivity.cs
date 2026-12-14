using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.ActivitySources;

public sealed record MergeInboxActivityInput(Guid Id, Guid WorkoutId);
public sealed record MergeInboxActivityOutput;

/// <summary>
/// Says an inbox activity is a workout the person already logged: no second workout is made, and it never comes back.
/// The workout gains the activity's recording (time, heart rate, energy) and, if it has none yet, its file.
/// </summary>
public class MergeInboxActivity(
    IUnitOfWork uow, ICurrentUser currentUser, ActivityInbox inbox, ActivityImporter importer, IEnumerable<IActivitySource> sources) : IUseCase<MergeInboxActivityInput, MergeInboxActivityOutput>
{
    public async Task<MergeInboxActivityOutput> Execute(MergeInboxActivityInput input, CancellationToken ct = default)
    {
        var item = await ActivityInbox.Find(uow, currentUser.UserId, input.Id, ct);
        var workout = await uow.Repo<ILoggedWorkoutRepository>().ById(new LoggedWorkoutId(input.WorkoutId));
        if (!workout.HasValue || workout.Value.UserId != currentUser.UserId)
            throw new LoggedWorkoutNotFoundException("That workout was not found.");

        // Checked before anything is fetched or changed.
        if (item.Status != InboxStatus.Pending) throw new InboxActivityConflictException("This activity was already decided.");
        var track = await importer.InboxTrack(sources, item, uow, ct);
        item.MergeInto(input.WorkoutId);
        // The workout keeps the device's recording: its route and heart rate show on the log.
        await inbox.Merge(uow, item, workout.Value, track, ct);
        await uow.Repo<IInboxActivityRepository>().Save(item);
        await uow.Do(ct);
        return new MergeInboxActivityOutput();
    }
}

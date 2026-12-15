using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.ActivitySources;

public sealed record MergeInboxActivityInput(Guid Id, Guid WorkoutId);
public sealed record MergeInboxActivityOutput;

/// <summary>
/// Says an inbox activity is a workout the person already logged: no second workout is made, and it never comes back.
/// The workout gains the activity's recording (time, heart rate, energy), and its route when the workout has
/// one cardio exercise without a file.
/// </summary>
public class MergeInboxActivity(IUnitOfWork uow, ICurrentUser currentUser, InboxTracks tracks) : IUseCase<MergeInboxActivityInput, MergeInboxActivityOutput>
{
    public async Task<MergeInboxActivityOutput> Execute(MergeInboxActivityInput input, CancellationToken ct = default)
    {
        var item = await ActivityInbox.Find(uow, currentUser.UserId, input.Id, ct);
        var workout = await uow.Repo<ILoggedWorkoutRepository>().ById(new LoggedWorkoutId(input.WorkoutId));
        if (!workout.HasValue || workout.Value.UserId != currentUser.UserId)
            throw new LoggedWorkoutNotFoundException("That workout was not found.");

        try { item.MergeInto(input.WorkoutId); }
        catch (InvalidOperationException ex) { throw new InboxActivityConflictException(ex.Message); }
        // The workout keeps the device's recording: its time and heart rate show on the log.
        if (workout.Value.AttachActivity(ActivityInbox.Recording(item)))
            await uow.Repo<ILoggedWorkoutRepository>().Save(workout.Value);
        await tracks.Attach(uow, item, workout.Value, ct);
        await uow.Repo<Bloom.Domain.ActivitySources.IInboxActivityRepository>().Save(item);
        await uow.Do(ct);
        return new MergeInboxActivityOutput();
    }
}

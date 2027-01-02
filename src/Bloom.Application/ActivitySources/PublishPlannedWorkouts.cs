using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;

namespace Bloom.Application.ActivitySources;

public sealed record PublishPlannedWorkoutsInput(string Source);
/// <param name="Problem">Why it didn't work; null when the calendar is up to date.</param>
public sealed record PublishPlannedWorkoutsOutput(PublishProblem? Problem);

/// <summary>Sends the current user's planned workouts to one connected app now, because they asked ("Sync now"). Does nothing when it isn't connected.</summary>
public class PublishPlannedWorkouts(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IPlannedWorkoutPublisher> publishers,
    PlannedWorkoutPublishing publishing
) : IUseCase<PublishPlannedWorkoutsInput, PublishPlannedWorkoutsOutput>
{
    public async Task<PublishPlannedWorkoutsOutput> Execute(PublishPlannedWorkoutsInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var connection = await repo.ByUserId(currentUser.UserId, input.Source, ct);
        if (!connection.HasValue || publishers.FirstOrDefault(p => p.Source == input.Source) is not { } publisher) return new PublishPlannedWorkoutsOutput(null);

        await publishing.Run(connection.Value.Id, publisher, DateTime.UtcNow, asked: true, ct);
        var after = await repo.ByUserId(currentUser.UserId, input.Source, ct);
        return new PublishPlannedWorkoutsOutput(after.HasValue ? after.Value.PublishProblem : null);
    }
}

using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Shared;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.LoggedWorkouts;

public sealed record DeleteLoggedWorkoutsInput(IReadOnlyList<Guid> LoggedWorkoutIds);

/// <param name="Deleted">How many were removed; ids that aren't yours or are already gone are skipped.</param>
public sealed record DeleteLoggedWorkoutsOutput(int Deleted);

/// <summary>
/// Deletes many workouts at once (cleaning up after a source logged too much), in one save: all of them or none.
/// Only the person's own workouts are touched.
/// </summary>
public class DeleteLoggedWorkouts(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<DeleteLoggedWorkouts> logger
) : IUseCase<DeleteLoggedWorkoutsInput, DeleteLoggedWorkoutsOutput>
{
    public const int MaxPerRequest = 1000;

    public async Task<DeleteLoggedWorkoutsOutput> Execute(DeleteLoggedWorkoutsInput input, CancellationToken ct = default)
    {
        if (input.LoggedWorkoutIds.Count > MaxPerRequest)
            throw new ArgumentException($"At most {MaxPerRequest} workouts at a time.", nameof(input));

        var repo = uow.Repo<ILoggedWorkoutRepository>();
        var ids = input.LoggedWorkoutIds.Distinct().Select(id => EntityId.New<LoggedWorkoutId>(id)).ToList();
        var logs = await repo.ByIds(currentUser.UserId, ids, ct);
        await DeletedActivities.Remember(uow, logs, ct);
        foreach (var log in logs) await repo.Remove(log);
        await uow.Do(ct);

        logger.LogInformation("LoggedWorkouts deleted | Count: {Count} of {Asked} - User: {UserId}", logs.Count, ids.Count, currentUser.UserId);
        return new DeleteLoggedWorkoutsOutput(logs.Count);
    }
}

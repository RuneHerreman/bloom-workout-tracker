using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Data.Filters;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace Bloom.Application.LoggedWorkouts;

public sealed record FindUserLoggedWorkoutsInput(
    string? Name = null,
    DateTime? From = null,
    DateTime? To = null,
    string? Gear = null,
    bool Tracks = true,
    WorkoutKinds Kinds = WorkoutKinds.Workout
);

public sealed record FindUserLoggedWorkoutsOutput(IReadOnlyList<LoggedWorkoutData> Logs);

public class FindUserLoggedWorkouts(
    ICurrentUser currentUser,
    IFindLoggedWorkoutsQuery query
) : IUseCase<FindUserLoggedWorkoutsInput, FindUserLoggedWorkoutsOutput>
{
    public async Task<FindUserLoggedWorkoutsOutput> Execute(FindUserLoggedWorkoutsInput input, CancellationToken ct = default)
    {
        var filter = LoggedWorkoutDataFilters.ByProperty(currentUser.UserId.Value, input.Name, input.From, input.To, input.Gear);
        var logs = input.Tracks ? await query.FetchWithTracks(input.Kinds, filter, ct) : await query.Fetch(input.Kinds, filter, ct);

        return new FindUserLoggedWorkoutsOutput(logs);
    }
}

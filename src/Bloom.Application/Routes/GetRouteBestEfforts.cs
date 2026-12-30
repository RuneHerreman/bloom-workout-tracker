using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Routes;

/// <param name="WorkoutId">A route is addressed by the id of the workout it belongs to.</param>
/// <param name="Exercise">Which exercise's route (its order in the workout); null: the first.</param>
public sealed record GetRouteBestEffortsInput(Guid WorkoutId, int? Exercise = null);

/// <param name="Efforts">The fastest stretches inside this activity, in catalogue order (shortest first); empty when it has none
/// (too short, no clock, another sport) or they aren't calculated yet.</param>
public sealed record GetRouteBestEffortsOutput(Guid WorkoutId, IReadOnlyList<BestEffortData> Efforts);

/// <summary>The best efforts of one of the user's activities, flagged as PR where they beat everything before them.</summary>
public class GetRouteBestEfforts(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetRouteBestEffortsInput, GetRouteBestEffortsOutput>
{
    public async Task<GetRouteBestEffortsOutput> Execute(GetRouteBestEffortsInput input, CancellationToken ct = default)
    {
        var routes = uow.Repo<IActivityRouteRepository>();
        var found = await routes.ByWorkout(EntityId.New<LoggedWorkoutId>(input.WorkoutId), input.Exercise, ct);
        if (!found.HasValue || found.Value.UserId != currentUser.UserId || found.Value.Status != RouteStatus.Processed)
            throw new RouteNotFoundException($"No processed route for workout {input.WorkoutId}");

        var route = found.Value;
        var flagged = BestEffortRecords.Flag(await routes.BestEffortsOf(currentUser.UserId, WorkoutKinds.Workout, ct));
        var efforts = BestEffortCatalogue.All
            .Select(d => flagged.TryGetValue(d.Key, out var list) ? list.FirstOrDefault(e => e.WorkoutId == input.WorkoutId && e.ExerciseOrder == route.ExerciseOrder)?.Effort : null)
            .OfType<BestEffortData>()
            .ToList();
        return new GetRouteBestEffortsOutput(input.WorkoutId, efforts);
    }
}

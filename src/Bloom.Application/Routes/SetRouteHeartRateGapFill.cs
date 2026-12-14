using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Routes;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Routes;

/// <param name="WorkoutId">The route's workout.</param>
/// <param name="Fill">Fill the gaps in this activity's heart rate from the watch (true) or show its own heart rate only (false).</param>
/// <param name="Exercise">Which exercise's route (its order in the workout); null: the first.</param>
public sealed record SetRouteHeartRateGapFillInput(Guid WorkoutId, bool Fill, int? Exercise = null);

/// <param name="FilledPoints">How many points of the activity are now filled in from the watch.</param>
public sealed record SetRouteHeartRateGapFillOutput(bool Fill, int FilledPoints);

/// <summary>
/// The per-activity switch for <c>feedback.fillHeartRateGaps</c>: on fills this activity's gaps from the heart rate Bloom
/// stored (nothing is asked from the source), off takes the filled points out again. The choice sticks to the activity,
/// so the background job follows it instead of the setting.
/// </summary>
public class SetRouteHeartRateGapFill(IUnitOfWork uow, ICurrentUser currentUser, TimeProvider time)
    : IUseCase<SetRouteHeartRateGapFillInput, SetRouteHeartRateGapFillOutput>
{
    public async Task<SetRouteHeartRateGapFillOutput> Execute(SetRouteHeartRateGapFillInput input, CancellationToken ct = default)
    {
        var routes = uow.Repo<IActivityRouteRepository>();
        var found = await routes.ByWorkout(EntityId.New<LoggedWorkoutId>(input.WorkoutId), input.Exercise, ct);
        if (!found.HasValue || found.Value.UserId != currentUser.UserId || found.Value.Status != RouteStatus.Processed)
            throw new RouteNotFoundException($"No processed route for workout {input.WorkoutId}");
        var route = found.Value;

        route.ChooseHeartRateGapFill(input.Fill);
        if (input.Fill) await SubstituteHeartRate.Borrow(route, substitute: false, fillGaps: true, uow, time.GetUtcNow().UtcDateTime, ct);
        else route.UnfillHeartRateGaps();

        await routes.Save(route);
        await uow.Do(ct);
        return new SetRouteHeartRateGapFillOutput(input.Fill, route.Streams?.HrFilled?.Count(f => f) ?? 0);
    }
}

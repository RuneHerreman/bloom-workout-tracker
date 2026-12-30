using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Insights;

/// <param name="Today">The client's date.</param>
public sealed record GetVo2MaxEstimateInput(DateOnly Today);

/// <param name="Value">ml/kg/min, to one decimal.</param>
/// <param name="WorkoutId">The run it comes from.</param>
/// <param name="Date">The day of that run (UTC).</param>
/// <param name="Label">The best effort it's worked out from, e.g. "5 km".</param>
/// <param name="DurationS">How long that effort took.</param>
public sealed record Vo2MaxEstimateData(double Value, Guid WorkoutId, DateOnly Date, string Label, double DurationS);

/// <param name="Enabled">False when the estimate or Cardio is switched off.</param>
/// <param name="HasWatchValue">A watch sent a value in the same 90 days, which is shown instead of an estimate.</param>
/// <param name="Estimate">Null when off, when there's a watch value, or when no run in the last 90 days is long enough.</param>
public sealed record GetVo2MaxEstimateOutput(bool Enabled, bool HasWatchValue, Vo2MaxEstimateData? Estimate);

/// <summary>VO2 max from the best run efforts of the last 90 days, for those without a watch value (#211). Worked out when asked.</summary>
public class GetVo2MaxEstimate(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetVo2MaxEstimateInput, GetVo2MaxEstimateOutput>
{
    public const int WindowDays = 90;
    private const double MinDistanceM = 3000;

    public async Task<GetVo2MaxEstimateOutput> Execute(GetVo2MaxEstimateInput input, CancellationToken ct = default)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        if (user.Value.Preferences is not { Vo2MaxEstimate: true, CardioModule: true }) return new GetVo2MaxEstimateOutput(false, false, null);

        var from = DateOnly.FromDayNumber(Math.Max(0, input.Today.DayNumber - (WindowDays - 1)));
        var heart = await uow.Repo<IHeartMetricsRepository>().ForUser(currentUser.UserId, from, input.Today, ct);
        if (heart.Any(h => h.Vo2Max is not null)) return new GetVo2MaxEstimateOutput(true, true, null);

        // A day of slack, for a client whose clock isn't the stored time zone.
        var to = DateOnly.FromDayNumber(Math.Min(input.Today.DayNumber + 1, DateOnly.MaxValue.DayNumber));
        var routes = await uow.Repo<IActivityRouteRepository>().BestEffortsOf(currentUser.UserId, WorkoutKinds.Workout, ct);
        var zone = LocalDays.ZoneOf(user.Value);
        var best = routes
            .Select(r => (Route: r, Date: LocalDays.Of(r.StartedAt, zone)))
            .Where(x => x.Date >= from && x.Date <= to)
            .SelectMany(x => x.Route.Efforts, (x, effort) => (x.Route, x.Date, Effort: effort, Definition: BestEffortCatalogue.Find(effort.Key)))
            // Distance efforts are only found in runs.
            .Where(x => x.Definition is { Kind: EffortKind.Distance, Target: >= MinDistanceM })
            .Select(x => new Vo2MaxEstimateData(
                Vo2MaxFormula.Estimate(x.Effort.DistanceM, x.Effort.DurationS), x.Route.WorkoutId, x.Date, x.Definition!.Label, x.Effort.DurationS))
            .OrderByDescending(e => e.Value).ThenByDescending(e => e.Date)
            .FirstOrDefault();

        return new GetVo2MaxEstimateOutput(true, false, best is null ? null : best with { Value = Math.Round(best.Value, 1) });
    }
}

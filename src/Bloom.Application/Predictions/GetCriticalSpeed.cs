using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Predictions;

/// <param name="Today">The client's date.</param>
public sealed record GetCriticalSpeedInput(DateOnly Today);

/// <param name="Data">Null when Predictions or Cardio are switched off, or there is no fit yet (see <paramref name="Gap"/>).</param>
/// <param name="Gap">Why there is no fit: "NeedsEfforts", "NeedsSpread" or "NoFit". Null when there is one, or when it is switched off.</param>
/// <param name="Used">The efforts it looked at (2 to 15 minutes), shortest first. Empty when switched off.</param>
public sealed record GetCriticalSpeedOutput(CriticalSpeedData? Data, string? Gap, IReadOnlyList<CriticalSpeedEffortData> Used);

public sealed record CriticalSpeedEffortData(string Label, double DistanceM, double Seconds);

/// <param name="PaceSecondsPerKm">Critical speed as a pace.</param>
/// <param name="DPrimeM">D′ in metres.</param>
/// <param name="FastSecondsPerKm">The fast end of the range, null with two efforts.</param>
/// <param name="SlowSecondsPerKm">The slow end of the range, null with two efforts.</param>
/// <param name="StdErrPct">Standard error of critical speed in %, null with two efforts.</param>
/// <param name="Provisional">The error is unknown or above 2%, or D′ is outside what runners have.</param>
/// <param name="Comparisons">How critical speed and Riegel did on this person's own 5 and 10 km records; empty with too few.</param>
public sealed record CriticalSpeedData(
    double PaceSecondsPerKm, double DPrimeM, double? FastSecondsPerKm, double? SlowSecondsPerKm, double? StdErrPct, bool Provisional,
    IReadOnlyList<CriticalSpeedComparisonData> Comparisons);

/// <param name="Better">"CriticalSpeed", "Riegel" or "Equal" (within 0.1 point).</param>
public sealed record CriticalSpeedComparisonData(string Key, string Label, double CsMissPct, double RiegelMissPct, int Checks, string Better);

/// <summary>Critical speed and D′ from the last 12 weeks' best efforts (#325). Worked out when asked.</summary>
public class GetCriticalSpeed(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetCriticalSpeedInput, GetCriticalSpeedOutput>
{
    public async Task<GetCriticalSpeedOutput> Execute(GetCriticalSpeedInput input, CancellationToken ct = default)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        if (user.Value.Preferences is not { Predictions: true, CardioModule: true }) return new GetCriticalSpeedOutput(null, null, []);

        var zone = LocalDays.ZoneOf(user.Value);
        var routes = await uow.Repo<IActivityRouteRepository>().BestEffortsOf(currentUser.UserId, WorkoutKinds.Workout, ct);
        // A day of slack, for a client whose clock isn't the stored time zone.
        var to = DateOnly.FromDayNumber(Math.Min(input.Today.DayNumber + 1, DateOnly.MaxValue.DayNumber));
        var from = DateOnly.FromDayNumber(Math.Max(0, input.Today.DayNumber - RacePredictor.RecentDays));
        var result = CriticalSpeed.From(CriticalSpeed.Bests(routes, from, to, zone));
        var used = result.Used.Select(e => new CriticalSpeedEffortData(Routes.BestEffortCatalogue.Find(e.Key)!.Label, e.DistanceM, Math.Round(e.Seconds, 1))).ToList();
        if (result.Fit is not { } fit) return new GetCriticalSpeedOutput(null, result.Gap?.ToString(), used);

        var comparisons = CriticalSpeed.Backtest(routes, zone)
            .Select(c => new CriticalSpeedComparisonData(c.Key, c.Label, Math.Round(c.CsMissPct, 1), Math.Round(c.RiegelMissPct, 1), c.Checks,
                Math.Abs(c.CsMissPct - c.RiegelMissPct) < 0.1 ? "Equal" : c.CsMissPct < c.RiegelMissPct ? "CriticalSpeed" : "Riegel"))
            .ToList();
        // Two standard errors either side; speed is the other way round from pace.
        double? Pace(double sign) => fit.CsStdErrPct is { } e ? Math.Round(1000 / (fit.CsMps * (1 + sign * 2 * e / 100))) : null;
        return new GetCriticalSpeedOutput(new CriticalSpeedData(
            Math.Round(1000 / fit.CsMps), Math.Round(fit.DPrimeM), Pace(1), Pace(-1), fit.CsStdErrPct is { } se ? Math.Round(se, 2) : null, fit.Provisional, comparisons),
            null, used);
    }
}

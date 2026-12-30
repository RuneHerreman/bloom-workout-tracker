using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Predictions;

/// <param name="Today">The client's date.</param>
public sealed record GetRacePredictionsInput(DateOnly Today);

/// <param name="Predictions">Null when Predictions or Cardio are switched off, or no run in the last 12 weeks has a 5 km in it.</param>
public sealed record GetRacePredictionsOutput(RacePredictionsData? Predictions);

/// <param name="Exponent">Riegel's: time grows with distance to this power.</param>
/// <param name="Personal">The exponent is fitted from their own times; otherwise it's the population's 1.06.</param>
/// <param name="TypicalErrorPct">How far off it was for their own records; null with too few to say.</param>
/// <param name="Checks">How many records that was compared with.</param>
/// <param name="Races">Shortest first.</param>
public sealed record RacePredictionsData(double Exponent, bool Personal, double? TypicalErrorPct, int Checks, IReadOnlyList<RacePredictionData> Races);

/// <param name="Seconds">Null when it's more than four times as far as the longest recent effort.</param>
/// <param name="FastSeconds">The fast end of the range.</param>
/// <param name="SlowSeconds">The slow end of the range.</param>
/// <param name="NeededLabel">When there's no time: the effort it takes to say something, e.g. "10 km".</param>
/// <param name="FromLabel">The effort it's worked out from, e.g. "5 km".</param>
public sealed record RacePredictionData(
    string Key, string Label, double? Seconds, double? FastSeconds, double? SlowSeconds, string? NeededLabel, string FromLabel, double FromSeconds, DateOnly FromDate);

/// <summary>What the last 12 weeks' best efforts say about other race distances (#92). Worked out when asked.</summary>
public class GetRacePredictions(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetRacePredictionsInput, GetRacePredictionsOutput>
{
    /// <summary>The range either side, in %, until there's a backtest.</summary>
    private const double UncheckedMarginPct = 5;
    private const double MinMarginPct = 2;

    public async Task<GetRacePredictionsOutput> Execute(GetRacePredictionsInput input, CancellationToken ct = default)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        if (user.Value.Preferences is not { Predictions: true, CardioModule: true }) return new GetRacePredictionsOutput(null);

        var zone = LocalDays.ZoneOf(user.Value);
        var routes = await uow.Repo<IActivityRouteRepository>().BestEffortsOf(currentUser.UserId, WorkoutKinds.Workout, ct);
        // A day of slack, for a client whose clock isn't the stored time zone.
        var to = DateOnly.FromDayNumber(Math.Min(input.Today.DayNumber + 1, DateOnly.MaxValue.DayNumber));
        var bests = RacePredictor.Bests(routes, DateOnly.FromDayNumber(Math.Max(0, input.Today.DayNumber - RacePredictor.RecentDays)), to, zone);

        var backtest = RacePredictor.Backtest(routes, zone);
        var margin = Math.Max(MinMarginPct, backtest?.Pct ?? UncheckedMarginPct) / 100;
        var races = RacePredictor.Races
            .Select(race => (Race: race, Estimate: RacePredictor.Predict(bests, race)))
            .Where(x => x.Estimate is not null)
            .Select(x =>
            {
                var (seconds, from) = x.Estimate!;
                return new RacePredictionData(x.Race.Key, x.Race.Label, Round(seconds), Round(seconds * (1 - margin)), Round(seconds * (1 + margin)),
                    seconds is null ? RacePredictor.Races.First(d => d.Target * RacePredictor.MaxStretch >= x.Race.Target).Label : null,
                    RacePredictor.Races.First(d => d.Key == from.Key).Label, from.Seconds, from.On);
            })
            .ToList();
        if (races.Count == 0) return new GetRacePredictionsOutput(null);

        var curve = RacePredictor.Curve(bests);
        return new GetRacePredictionsOutput(new RacePredictionsData(
            Math.Round(curve.Exponent, 3), curve.Personal, backtest is { } b ? Math.Round(b.Pct, 1) : null, backtest?.Checks ?? 0, races));
    }

    private static double? Round(double? seconds) => seconds is { } s ? Math.Round(s) : null;
}

using Bloom.Application.Contracts.Ports;
using Bloom.Application.Injuries;
using Bloom.Application.Insights;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Predictions;

/// <param name="Today">The client's date.</param>
public sealed record GetLiftPredictionInput(Guid ExerciseId, DateOnly Today);

/// <param name="Prediction">Null when Predictions are switched off or there's too little recent history of the lift.</param>
public sealed record GetLiftPredictionOutput(LiftPredictionData? Prediction);

/// <param name="Days">The estimated 1RM for today and every day of the next 12 weeks.</param>
/// <param name="Sessions">How many sessions of the last 12 weeks it's based on.</param>
/// <param name="TypicalErrorKg">How far off predictions four weeks ahead were in the past year; null with too few to say.</param>
/// <param name="TypicalErrorPct">The same, in %.</param>
/// <param name="Checks">How many past predictions that was.</param>
public sealed record LiftPredictionData(IReadOnlyList<LiftPredictionDay> Days, int Sessions, double? TypicalErrorKg, double? TypicalErrorPct, int Checks);

/// <param name="LowKg">8 in 10 sessions are expected between low and high.</param>
public sealed record LiftPredictionDay(DateOnly Date, double Kg, double LowKg, double HighKg);

/// <summary>Where a lift's estimated 1RM is heading (#92): see <see cref="TrendProjection"/>. Worked out when asked.</summary>
public class GetLiftPrediction(IUnitOfWork uow, ICurrentUser currentUser, ITrainingSetsQuery setsQuery) : IUseCase<GetLiftPredictionInput, GetLiftPredictionOutput>
{
    /// <summary>The backtest looks a year back, and what it predicts from before that.</summary>
    private const int LookBackDays = 366 + TrendProjection.BacktestDays + TrendProjection.WindowDays;

    public async Task<GetLiftPredictionOutput> Execute(GetLiftPredictionInput input, CancellationToken ct = default)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        if (input.Today.Year is < 2000 or > 9000) throw new BloomGeneralException("'today' must be today's date.");
        if (!user.Value.Preferences.Predictions) return new GetLiftPredictionOutput(null);

        var from = input.Today.AddDays(-LookBackDays).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        // A lift held back by an injury says nothing about where it's heading (#396).
        var injured = await InjurySet.Of(uow, user.Value, ct);
        List<TrendPoint> points = [.. (await setsQuery.Fetch(currentUser.UserId.Value, WorkoutKinds.Workout, from, ct))
            .Where(s => s.ExerciseId == input.ExerciseId && InsightSeries.IsWorking(s) && s.Type != ExerciseType.Cardio && s.TotalKg is > 0 && s.Reps is > 0 && !injured.Affects(s.ExerciseId, s.Day))
            .GroupBy(s => s.Day)
            .OrderBy(g => g.Key)
            .Select(g => new TrendPoint(g.Key, (double)g.Max(s => InsightSeries.E1rm(InsightSeries.Kg(s), s.Reps!.Value, s.Rir))))];

        if (TrendProjection.Fit(points, input.Today) is not { } line) return new GetLiftPredictionOutput(null);
        var backtest = TrendProjection.Backtest(points, input.Today);
        return new GetLiftPredictionOutput(new LiftPredictionData(
            [.. Enumerable.Range(0, TrendProjection.HorizonDays + 1).Select(i =>
            {
                var date = input.Today.AddDays(i);
                var (kg, margin) = (line.At(date), line.SessionMargin(date));
                return new LiftPredictionDay(date, Round(kg), Round(Math.Max(0, kg - margin)), Round(kg + margin));
            })],
            line.Sessions, backtest is null ? null : Round(backtest.TypicalError), backtest is null ? null : Round(backtest.TypicalErrorPct), backtest?.Checks ?? 0));
    }

    private static double Round(double v) => Math.Round(v, 1, MidpointRounding.AwayFromZero);
}

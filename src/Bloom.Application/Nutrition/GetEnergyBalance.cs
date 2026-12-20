using Bloom.Application.Body;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Health;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="Today">The client's date.</param>
/// <param name="Date">Any day of the last week asked for.</param>
/// <param name="Weeks">How many weeks, ending with that one.</param>
public sealed record GetEnergyBalanceInput(DateOnly Today, DateOnly Date, int Weeks);

/// <param name="Balance">Null when Nutrition or Energy balance is switched off.</param>
public sealed record GetEnergyBalanceOutput(EnergyBalanceData? Balance);

/// <param name="Missing">What resting energy can't be worked out without ("weight", "height", "birthDate"); then there are no weeks.</param>
/// <param name="Weeks">Oldest first.</param>
public sealed record EnergyBalanceData(IReadOnlyList<string> Missing, IReadOnlyList<EnergyWeekData> Weeks);

/// <param name="CountedDays">Days with a complete food log, today not included: what the totals and verdict cover.</param>
/// <param name="BurnKcal">Total over the counted days.</param>
/// <param name="BalanceKcal">Average per counted day, intake minus burn.</param>
/// <param name="Verdict">Deficit, Maintenance or Surplus; null with too few counted days.</param>
/// <param name="WeeklyKg">The weight change a week at this balance.</param>
/// <param name="Anchored">The burns were shifted to match what food and weight say.</param>
public sealed record EnergyWeekData(
    DateOnly WeekStart, IReadOnlyList<EnergyDayData> Days, int CountedDays, int? BurnKcal, int? IntakeKcal,
    int? BalanceKcal, string? Verdict, double? WeeklyKg, bool Anchored);

/// <param name="BurnKcal">Null for a day still to come.</param>
/// <param name="IntakeKcal">What is logged, complete or not; null with nothing logged.</param>
/// <param name="BalanceKcal">Only on a counted day.</param>
/// <param name="Estimated">A workout without heart rate went into the burn.</param>
/// <param name="InProgress">Today.</param>
public sealed record EnergyDayData(
    DateOnly Date, int? BurnKcal, int? IntakeKcal, int? BalanceKcal, bool Estimated, bool InProgress);

/// <summary>
/// What you burned and ate per day and week (#260), worked out on read with <see cref="EnergyBurn"/>. Never writes.
/// </summary>
public class GetEnergyBalance(IUnitOfWork uow, ICurrentUser currentUser, IEnergyWorkoutsQuery workoutsQuery, TrainingLoadOptions options)
    : IUseCase<GetEnergyBalanceInput, GetEnergyBalanceOutput>
{
    public const int MaxWeeks = 12;

    public async Task<GetEnergyBalanceOutput> Execute(GetEnergyBalanceInput input, CancellationToken ct = default)
    {
        NutritionInput.Date(input.Today);
        NutritionInput.Date(input.Date);
        if (input.Weeks is < 1 or > MaxWeeks)
            throw new InvalidNutritionException($"Weeks is 1 to {MaxWeeks}.");
        if (input.Date > input.Today || input.Date < input.Today.AddDays(-Expenditure.MaxHistoryDays))
            throw new InvalidNutritionException("The week is in the last two years, up to today.");

        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var user = found.Value;
        var on = user.Preferences;
        if (!on.NutritionModule || !on.EnergyBalance)
            return new GetEnergyBalanceOutput(null);

        var inputs = await ExpenditureSync.Load(uow, user, input.Today, ct);
        var missing = new List<string>();
        if (inputs.Person.WeightKg <= 0) missing.Add("weight");
        if (user.Height <= 0) missing.Add("height");
        if (user.BirthDate == default) missing.Add("birthDate");
        if (missing.Count > 0)
            return new GetEnergyBalanceOutput(new EnergyBalanceData(missing, []));

        var monday = input.Date.AddDays(-(((int)input.Date.DayOfWeek + 6) % 7));
        var first = monday.AddDays(-7 * (input.Weeks - 1));
        // The anchor looks back a whole estimate window from the first week.
        var from = first.AddDays(-Expenditure.WindowDays);
        var to = monday.AddDays(6) < input.Today ? monday.AddDays(6) : input.Today;
        var days = await Burns(user, inputs, from, to, ct);

        var weeks = Enumerable.Range(0, input.Weeks)
            .Select(i => Week(first.AddDays(7 * i), days, inputs, input.Today, on.ExpenditureEstimate))
            .ToList();
        return new GetEnergyBalanceOutput(new EnergyBalanceData([], weeks));
    }

    private sealed record Burned(double Kcal, double? Intake, bool Counted, bool Estimated);

    private async Task<Dictionary<DateOnly, Burned>> Burns(
        User user, ExpenditureSync.Inputs inputs, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var zone = LocalDays.ZoneOf(user);
        var start = LocalDays.StartUtc(from, zone);
        var end = LocalDays.StartUtc(to.AddDays(1), zone);
        var efforts = user.Preferences.CardioModule
            ? (await uow.Repo<IActivityRouteRepository>().EffortsOf(user.Id, ct)).ToLookup(e => e.WorkoutId)
            : Enumerable.Empty<RouteEffort>().ToLookup(e => e.WorkoutId);
        var workouts = (await workoutsQuery.Fetch(user.Id.Value, start, end, ct))
            .Select(w => WithFiles(w, [.. efforts[w.WorkoutId]]))
            .ToLookup(w => LocalDays.Of(w.LoggedAt, zone));

        var activity = user.Preferences.HealthDataModule
            ? await uow.Repo<IDailyActivityRepository>().ForUser(user.Id, from, to, ct)
            : [];
        var active = HealthSourcePriority.PreferredPerDay(activity.Where(a => a.ActiveKcal > 0))
            .ToDictionary(a => a.Date, a => (double)a.ActiveKcal!.Value);
        // Several sources can report the same day; the highest count is the one that missed the least.
        var steps = activity.Where(a => a.Steps > 0).GroupBy(a => a.Date).ToDictionary(g => g.Key, g => g.Max(a => a.Steps!.Value));

        var trend = WeightTrend.Trend(inputs.Weighins.Select(w => new WeighIn(WeighIn.DayIndex(w.Date), (double)w.WeightKg)));
        var intake = inputs.Intake.ToDictionary(d => d.Date);

        var result = new Dictionary<DateOnly, Burned>();
        for (var date = from; date <= to; date = date.AddDays(1))
        {
            var weighed = -1;
            while (weighed + 1 < inputs.Weighins.Count && inputs.Weighins[weighed + 1].Date <= date) weighed++;
            var weight = weighed >= 0 ? trend[weighed] : trend.Count > 0 ? trend[0] : inputs.Person.WeightKg;
            var age = date.Year - user.BirthDate.Year - (date < user.BirthDate.AddYears(date.Year - user.BirthDate.Year) ? 1 : 0);
            var resting = Expenditure.Bmr(inputs.Person with { WeightKg = weight, Age = age });
            var person = new BurnPerson(weight, age, user.Sex);
            var (kcal, estimated) = EnergyBurn.Activity(
                active.TryGetValue(date, out var measured) ? measured : null,
                steps.TryGetValue(date, out var count) ? count : null,
                [.. workouts[date].Select(w => EnergyBurn.Workout(w, person, resting, options.MinutesPerSet))],
                weight);

            double? eaten = intake.TryGetValue(date, out var food) ? food.Kcal : null;
            var complete = food.Complete;
            result[date] = new Burned(EnergyBurn.Day(resting, kcal, complete ? eaten : null), eaten, complete, estimated);
        }
        return result;
    }

    /// <summary>A cardio exercise's file fills in the time, distance and heart rate the sets don't have, and the climb.</summary>
    private static EnergyWorkoutData WithFiles(EnergyWorkoutData workout, IReadOnlyList<RouteEffort> efforts)
    {
        if (efforts.Count == 0) return workout;
        return workout with
        {
            Cardio = [.. workout.Cardio.Select(c => efforts.FirstOrDefault(e => e.Sport == c.Exercise) is { } e
                ? c with
                {
                    Seconds = c.Seconds ?? e.MovingSeconds ?? e.ElapsedSeconds,
                    DistanceM = c.DistanceM ?? (e.DistanceM > 0 ? e.DistanceM : null),
                    AvgHeartRate = e.AvgHr,
                    ElevationGainM = e.ElevationGainM,
                }
                : c)],
        };
    }

    private static EnergyWeekData Week(
        DateOnly start, Dictionary<DateOnly, Burned> days, ExpenditureSync.Inputs inputs, DateOnly today, bool estimateOn)
    {
        // The estimate as it stood at the end of that week, over the same window it was made from.
        var until = start.AddDays(6) < today ? start.AddDays(6) : today.AddDays(-1);
        var estimate = estimateOn ? inputs.Daily.LastOrDefault(d => d.Date <= until) : null;
        double? offset = null;
        if (estimate is { Quality: EstimateQuality.Medium or EstimateQuality.High })
        {
            var window = Enumerable.Range(0, Expenditure.WindowDays).Select(i => until.AddDays(-i))
                .Where(d => days.TryGetValue(d, out var b) && b.Counted)
                .Select(d => days[d].Kcal).ToList();
            if (window.Count > 0) offset = EnergyBurn.Offset(estimate.Kcal, window);
        }

        var balances = new List<double>();
        var burned = 0.0;
        var ate = 0.0;
        var output = Enumerable.Range(0, 7).Select(start.AddDays).Select(date =>
        {
            if (!days.TryGetValue(date, out var d))
                return new EnergyDayData(date, null, null, null, false, false);
            var burn = d.Kcal + (offset ?? 0);
            double? balance = null;
            if (d.Counted && date < today && d.Intake is { } eaten)
            {
                balance = eaten - burn;
                balances.Add(balance.Value);
                burned += burn;
                ate += eaten;
            }
            return new EnergyDayData(date, Round(burn), d.Intake is { } i ? Round(i) : null,
                balance is { } b ? Round(b) : null, d.Estimated, date == today);
        }).ToList();

        var any = balances.Count > 0;
        return new EnergyWeekData(
            start, output, balances.Count,
            any ? Round(burned) : null,
            any ? Round(ate) : null,
            any ? Round(balances.Average()) : null,
            EnergyBurn.Verdict(balances)?.ToString(),
            balances.Count >= EnergyBurn.MinVerdictDays ? Math.Round(balances.Average() * 7 / Expenditure.KcalPerKg, 2) : null,
            offset is not null);
    }

    private static int Round(double kcal) => (int)Math.Round(kcal / 10, MidpointRounding.AwayFromZero) * 10;
}

using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="Kind">Strength, Running, Walking, Hiking, Cycling, Swimming, Rowing, Elliptical or Other.</param>
/// <param name="SessionsPerWeek">More (+2) or fewer (-1) sessions of this kind a week than now.</param>
public sealed record TrainingChange(string Kind, int SessionsPerWeek);

/// <param name="Today">The client's date: the projection starts from what is known up to it.</param>
/// <param name="IntakeKcal">A steady daily intake.</param>
/// <param name="Weeks">How many weeks ahead.</param>
public sealed record ProjectWeightInput(DateOnly Today, int IntakeKcal, int Weeks, IReadOnlyList<TrainingChange>? Changes = null);

/// <param name="Projection">Null when Nutrition is switched off.</param>
public sealed record ProjectWeightOutput(WeightProjectionData? Projection);

/// <param name="Weeks">Week 0 is where you are now; then one entry per week with the middle line and its band.</param>
/// <param name="ExpenditureSource">Estimate (measured from your food and weight) or Formula (Expenditure estimate is off, or there is not enough data yet).</param>
/// <param name="RangeBasis">Why the band is as wide as it is, in words.</param>
/// <param name="RangeSource">What the band rests on: Formula (no measured expenditure), Short (under two weeks of it) or Measured (your own scatter).</param>
public sealed record WeightProjectionData(
    double StartWeightKg, int ExpenditureKcal, string ExpenditureSource, int IntakeKcal, string RangeBasis, string RangeSource,
    IReadOnlyList<ProjectedWeekData> Weeks, IReadOnlyList<TrainingEffectData> Training);

public sealed record ProjectedWeekData(int Week, DateOnly Ends, double WeightKg, double LowKg, double HighKg, int ExpenditureKcal);

/// <param name="Basis">Sessions (your last sessions of the kind) or MetEstimate (none logged, so a standard estimate).</param>
public sealed record TrainingEffectData(string Kind, int SessionsPerWeek, int KcalPerSession, string Basis);

/// <summary>
/// Where weight goes from an intake (#303, #304): start from the measured expenditure and weight trend, let expenditure
/// follow the weight and add what changed sessions burn. Shared by the macro page and the assistant. Never writes.
/// </summary>
public class ProjectWeight(IUnitOfWork uow, ICurrentUser currentUser, IEnergyWorkoutsQuery workoutsQuery, TrainingLoadOptions options)
    : IUseCase<ProjectWeightInput, ProjectWeightOutput>
{
    public const int MaxWeeks = 52;
    public const int MinIntakeKcal = 800;
    public const int MaxIntakeKcal = 8000;
    private const int SessionHistoryDays = 56;
    /// <summary>How far back the weekly rate looks, as for a weight goal.</summary>
    private const int RateDays = 28;

    public async Task<ProjectWeightOutput> Execute(ProjectWeightInput input, CancellationToken ct = default)
    {
        NutritionInput.Date(input.Today);
        if (input.Weeks is < 1 or > MaxWeeks) throw new InvalidNutritionException($"Weeks is 1 to {MaxWeeks}.");
        if (input.IntakeKcal is < MinIntakeKcal or > MaxIntakeKcal)
            throw new InvalidNutritionException($"Intake is {MinIntakeKcal} to {MaxIntakeKcal} kcal a day.");
        var changes = input.Changes ?? [];
        if (changes.Count > 8 || changes.Any(c => c.SessionsPerWeek is < -14 or > 14))
            throw new InvalidNutritionException("Change at most 8 kinds of training, by up to 14 sessions a week.");

        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var user = found.Value;
        if (!user.Preferences.NutritionModule) return new ProjectWeightOutput(null);

        var inputs = await ExpenditureSync.Load(uow, user, input.Today, ct);
        if (inputs.Missing.Contains("weight")) throw new InvalidNutritionException("Log your weight first: a projection needs somewhere to start.");
        if (inputs.Person is not { } person || inputs.ClampedFormulaKcal is not { } formula)
            throw new InvalidNutritionException("Add your height and date of birth to your profile first: a projection starts from what you burn.");
        var useEstimate = user.Preferences.ExpenditureEstimate && inputs.Daily.Count > 0;
        var expenditure = useEstimate ? inputs.Daily[^1].Kcal : formula;

        var weighIns = inputs.Weighins.Select(w => new WeighIn(WeighIn.DayIndex(w.Date), (double)w.WeightKg)).ToList();
        var trend = WeightTrend.Trend(weighIns);
        var rate = WeightTrend.WeeklyRate([.. weighIns.Where(w => w.Day > input.Today.DayNumber - RateDays)])?.KgPerWeek;
        var startWeight = WeightTrend.Current(weighIns, rate) ?? person.WeightKg;

        var training = await Training(user, person, startWeight, expenditure, changes, input.Today, ct);
        var perDay = training.Sum(t => t.SessionsPerWeek * (double)t.KcalPerSession) / 7;

        var (sdE, sdW, basis, rangeSource) = Scatter(inputs, weighIns, trend, useEstimate, input.Today);
        var weeks = WeightProjection.Project(startWeight, expenditure, input.IntakeKcal, input.Weeks, perDay, sdE, sdW);

        return new ProjectWeightOutput(new WeightProjectionData(
            Math.Round(startWeight, 2), Round10(expenditure), useEstimate ? "Estimate" : "Formula", input.IntakeKcal, basis, rangeSource,
            [new ProjectedWeekData(0, input.Today, Math.Round(startWeight, 2), Math.Round(startWeight, 2), Math.Round(startWeight, 2), Round10(expenditure)),
                .. weeks.Select(w => new ProjectedWeekData(
                    w.Number, input.Today.AddDays(7 * w.Number), Math.Round(w.WeightKg, 2), Math.Round(w.LowKg, 2), Math.Round(w.HighKg, 2), Round10(w.ExpenditureKcal)))],
            training));
    }

    private static int Round10(double kcal) => (int)Math.Round(kcal / 10, MidpointRounding.AwayFromZero) * 10;

    /// <summary>How much the person's own numbers scatter, and what that rests on.</summary>
    private static (double ExpenditureSd, double WeightSd, string Basis, string Source) Scatter(
        ExpenditureSync.Inputs inputs, IReadOnlyList<WeighIn> weighIns, IReadOnlyList<double> trend, bool useEstimate, DateOnly today)
    {
        var since = today.AddDays(-56);
        var weekly = inputs.Daily.Where(d => d.Date >= since).GroupBy(d => d.Date.AddDays(-(((int)d.Date.DayOfWeek + 6) % 7)))
            .Where(g => g.Count() >= 4).Select(g => g.Average(d => d.Kcal)).ToList();
        var sdE = useEstimate ? WeightProjection.Sd(weekly) : null;

        var recent = weighIns.Select((w, i) => (W: w, Residual: w.Kg - trend[i])).Where(x => x.W.Day >= WeighIn.DayIndex(today.AddDays(-28))).Select(x => x.Residual).ToList();
        var sdW = recent.Count >= 6 ? WeightProjection.Sd(recent) : null;

        var (source, basis) = !useEstimate
            ? ("Formula", "Expenditure comes from the formula (Expenditure estimate is off or there is not enough data yet), so the band is wide.")
            : sdE is null
                ? ("Short", "Under two weeks of expenditure data: the band is wide until there is more.")
                : ("Measured", "The band is how much your own expenditure estimate and weight trend have scattered lately (about two in three outcomes inside it).");
        return (sdE ?? WeightProjection.UnknownExpenditureSdKcal, sdW ?? WeightProjection.UnknownWeightSdKg, basis, source);
    }

    private async Task<List<TrainingEffectData>> Training(
        User user, FormulaInputs profile, double weightKg, double expenditure, IReadOnlyList<TrainingChange> changes, DateOnly today, CancellationToken ct)
    {
        if (changes.Count == 0) return [];

        var kinds = changes.Select(c => Enum.TryParse<ActivityKind>(c.Kind, ignoreCase: true, out var kind)
            ? kind
            : throw new InvalidNutritionException($"Kind of training is one of {string.Join(", ", Enum.GetNames<ActivityKind>())}.")).ToList();

        var person = new BurnPerson(weightKg, profile.Age, user.Sex);
        var resting = Expenditure.Bmr(profile with { WeightKg = weightKg });
        var zone = LocalDays.ZoneOf(user);
        var past = await workoutsQuery.Fetch(user.Id.Value, WorkoutKinds.Workout, LocalDays.StartUtc(today.AddDays(-SessionHistoryDays), zone), LocalDays.StartUtc(today.AddDays(1), zone), ct);
        var burns = past
            .Select(w => (Kind: w.Cardio.MaxBy(c => c.Seconds ?? c.DistanceM ?? 0) is { } main ? EnergyBurn.KindOf(main.Exercise, main.Discipline) : ActivityKind.Strength,
                Kcal: EnergyBurn.Workout(w, person, resting, options.MinutesPerSet).Kcal))
            .ToLookup(x => x.Kind, x => x.Kcal);

        return [.. changes.Zip(kinds, (change, kind) =>
        {
            var seen = burns[kind].ToList();
            return seen.Count > 0
                ? new TrainingEffectData(kind.ToString(), change.SessionsPerWeek, (int)Math.Round(seen.Average()), "Sessions")
                : new TrainingEffectData(kind.ToString(), change.SessionsPerWeek, (int)Math.Round(WeightProjection.MetKcalPerSession(kind, weightKg)), "MetEstimate");
        })];
    }
}

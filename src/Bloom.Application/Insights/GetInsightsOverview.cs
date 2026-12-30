using Bloom.Application.Body;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Application.Nutrition;
using Bloom.Application.Routes;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Insights;

/// <param name="Today">The user's local date: the last day of every series.</param>
public sealed record GetInsightsOverviewInput(DateOnly Today);

public sealed record OverviewWeek(int Workouts, decimal VolumeKg, decimal? AvgRir);

/// <param name="Spark">The estimated 1RM of the last sessions, oldest first.</param>
public sealed record OverviewLift(Guid ExerciseId, string Name, decimal CurrentE1rmKg, IReadOnlyList<decimal> Spark);

public sealed record OverviewMuscle(string Muscle, decimal Sets, decimal SetsPerWeek);

/// <param name="Weeks">The last 8 weeks, oldest first.</param>
/// <param name="MonthlyRecords">Records in each of the last 6 months.</param>
/// <param name="Lift">The lift trained in the most sessions over 6 months; null when nothing weighted was lifted.</param>
/// <param name="Muscles">The 6 areas with the most sets in the last 4 weeks.</param>
public sealed record OverviewTraining(
    int WeeklyGoal, IReadOnlyList<OverviewWeek> Weeks, IReadOnlyList<int> MonthlyRecords, OverviewLift? Lift, IReadOnlyList<OverviewMuscle> Muscles);

/// <param name="TrendKg">The smoothed weight now; null without a weigh-in.</param>
/// <param name="WeightLine">The trend at each weigh-in of the last 30 days.</param>
/// <param name="WeightDots">The weigh-ins themselves, same days.</param>
/// <param name="BodyFat">The last 12 body fat readings, oldest first.</param>
public sealed record OverviewBodyStats(decimal? TrendKg, IReadOnlyList<decimal> WeightLine, IReadOnlyList<decimal> WeightDots, IReadOnlyList<decimal> BodyFat);

/// <param name="WeeklyKm">Cardio distance in the last 8 weeks.</param>
/// <param name="Best">The 5 km if there is one, else the first best effort; null without GPS activities.</param>
/// <param name="BestProgression">How long each step of that record took, oldest first (seconds).</param>
public sealed record OverviewCardio(IReadOnlyList<decimal> WeeklyKm, BestEffortData? Best, string? BestSport, IReadOnlyList<double> BestProgression);

/// <summary>Seven days ending today (VO2 max: 90, it updates rarely), oldest first; a day without a reading is null.</summary>
/// <param name="ActiveMinutes">Towards the WHO range: a vigorous minute counts as two.</param>
public sealed record OverviewHealth(IReadOnlyList<int?> SleepMin, IReadOnlyList<decimal?> Hrv, IReadOnlyList<int?> RestingHr, IReadOnlyList<int?> Steps,
    IReadOnlyList<decimal?> HeartRate, IReadOnlyList<decimal?> Vo2Max, IReadOnlyList<decimal?> SpO2, IReadOnlyList<decimal?> Respiratory,
    IReadOnlyList<OverviewSleepStages?> SleepStages, Vo2MaxEstimateData? Vo2MaxEstimate, IReadOnlyList<int?> ActiveMinutes);

/// <summary>One night's minutes per stage, for a stacked bar; null when the source has no stages for it.</summary>
public sealed record OverviewSleepStages(int DeepMin, int LightMin, int RemMin);

public sealed record OverviewFoodDay(bool Logged, decimal Kcal, decimal ProteinG, decimal FatG, decimal CarbsG);

/// <param name="Days">Seven days ending today, oldest first.</param>
public sealed record OverviewFood(IReadOnlyList<OverviewFoodDay> Days, int? TargetKcal, int? TargetProteinG);

/// <param name="Weekly">Expenditure per week of the last 8, null when a week has no estimate.</param>
/// <param name="Balance">Intake minus expenditure per week, null without a full week of both.</param>
public sealed record OverviewExpenditure(int Kcal, IReadOnlyList<int?> Weekly, IReadOnlyList<int?> Balance);

/// <summary>A section is null when its module (or feedback setting) is off: it isn't worked out then.</summary>
public sealed record GetInsightsOverviewOutput(
    OverviewTraining Training,
    IReadOnlyList<double>? LoadFitness,
    OverviewBodyStats Body,
    OverviewCardio? Cardio,
    OverviewHealth? Health,
    OverviewFood? Food,
    OverviewExpenditure? Expenditure);

/// <summary>
/// Everything the Insights index tiles draw, in one call, in the shape they draw it: short series, no history. The
/// graphs behind each tile ask for their own, longer ranges.
/// </summary>
public class GetInsightsOverview(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IUseCase<GetTrainingSeriesInput, GetTrainingSeriesOutput> training,
    IUseCase<GetLiftSeriesInput, GetLiftSeriesOutput> lifts,
    IUseCase<GetMuscleSeriesInput, GetMuscleSeriesOutput> muscles,
    IUseCase<GetCardioSeriesInput, GetCardioSeriesOutput> cardio,
    IUseCase<GetTrainingLoadInput, GetTrainingLoadOutput> load,
    IUseCase<ListBodyMeasurementsInput, ListBodyMeasurementsOutput> body,
    IUseCase<GetBestEffortsInput, GetBestEffortsOutput> efforts,
    IUseCase<GetHealthDataInput, GetHealthDataOutput> health,
    IUseCase<GetActiveMinutesInput, GetActiveMinutesOutput> activeMinutes,
    IUseCase<GetFoodDaysInput, GetFoodDaysOutput> foodDays,
    IUseCase<GetExpenditureInput, GetExpenditureOutput> expenditure,
    IUseCase<GetVo2MaxEstimateInput, GetVo2MaxEstimateOutput> vo2MaxEstimate)
    : IUseCase<GetInsightsOverviewInput, GetInsightsOverviewOutput>
{
    private const int WeekCount = 8, MonthCount = 6, WeightDays = 30, BodyFatReadings = 12, TopMuscles = 6, Days = 7, Vo2Days = 90;

    public async Task<GetInsightsOverviewOutput> Execute(GetInsightsOverviewInput input, CancellationToken ct = default)
    {
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        var prefs = found.Value.Preferences;
        var today = input.Today;

        return new GetInsightsOverviewOutput(
            await Training(today, ct),
            prefs.TrainingScienceModule ? await LoadFitness(today, ct) : null,
            await Body(today, ct),
            prefs.CardioModule ? await Cardio(today, ct) : null,
            prefs.HealthDataModule ? await Health(today, ct) : null,
            prefs.NutritionModule ? await Food(today, ct) : null,
            prefs.NutritionModule && prefs.ExpenditureEstimate ? await Expenditure(today, ct) : null);
    }

    private async Task<OverviewTraining> Training(DateOnly today, CancellationToken ct)
    {
        var weeks = await training.Execute(new GetTrainingSeriesInput(today.AddDays(-(WeekCount * 7 - 1)), today, InsightBucket.Week), ct);
        var months = await training.Execute(new GetTrainingSeriesInput(new DateOnly(today.Year, today.Month, 1).AddMonths(-(MonthCount - 1)), today, InsightBucket.Month), ct);
        var lift = await lifts.Execute(new GetLiftSeriesInput(null, today.AddMonths(-6), today), ct);
        var areas = await muscles.Execute(new GetMuscleSeriesInput(null, today.AddDays(-27), today, InsightBucket.Week), ct);

        var top = lift.Lifts.FirstOrDefault(l => l.ExerciseId == lift.Selected);
        return new OverviewTraining(
            weeks.WeeklyGoal,
            [.. weeks.Points.TakeLast(WeekCount).Select(p => new OverviewWeek(p.Workouts, p.VolumeKg, p.AvgRir))],
            [.. months.Points.TakeLast(MonthCount).Select(p => p.Records)],
            top is null ? null : new OverviewLift(top.ExerciseId, top.Name, top.CurrentE1rmKg, top.Spark),
            [.. areas.Muscles.Take(TopMuscles).Select(m => new OverviewMuscle(m.Muscle, m.Sets, m.SetsPerWeek))]);
    }

    private async Task<IReadOnlyList<double>?> LoadFitness(DateOnly today, CancellationToken ct)
    {
        var result = await load.Execute(new GetTrainingLoadInput(today.AddDays(-(WeekCount * 7 - 1)), today), ct);
        return result.Load?.Days.Where(d => d.Fitness is not null).Select(d => d.Fitness!.Value).ToList();
    }

    private async Task<OverviewBodyStats> Body(DateOnly today, CancellationToken ct)
    {
        var entries = (await body.Execute(new ListBodyMeasurementsInput(null, today), ct)).Entries.OrderBy(e => e.Date).ToList();
        var trend = WeightTrend.Trend(entries.Select(e => new WeighIn(WeighIn.DayIndex(e.Date), (double)e.WeightKg)));
        var recent = entries.Select((e, i) => (e, t: trend[i])).Where(x => x.e.Date > today.AddDays(-WeightDays)).ToList();
        return new OverviewBodyStats(
            trend.Count == 0 ? null : decimal.Round((decimal)trend[^1], 2),
            [.. recent.Select(x => decimal.Round((decimal)x.t, 2))],
            [.. recent.Select(x => x.e.WeightKg)],
            [.. entries.Where(e => e.BodyFatPct is not null).TakeLast(BodyFatReadings).Select(e => e.BodyFatPct!.Value)]);
    }

    private async Task<OverviewCardio> Cardio(DateOnly today, CancellationToken ct)
    {
        var weeks = await cardio.Execute(new GetCardioSeriesInput(null, today.AddDays(-(WeekCount * 7 - 1)), today, InsightBucket.Week), ct);
        var records = (await efforts.Execute(new GetBestEffortsInput(), ct)).Records;
        var five = records.FirstOrDefault(r => r.Key == "5k") ?? records.FirstOrDefault();
        return new OverviewCardio(
            [.. weeks.Points.TakeLast(WeekCount).Select(p => p.DistanceKm)],
            five?.Best.Effort, five?.Sport, [.. five?.Progression.Select(p => p.Effort.DurationS) ?? []]);
    }

    private async Task<OverviewHealth> Health(DateOnly today, CancellationToken ct)
    {
        var data = await health.Execute(new GetHealthDataInput(today.AddDays(-(Vo2Days - 1)), today), ct);
        var days = Enumerable.Range(0, Days).Select(i => today.AddDays(i - Days + 1)).ToList();
        var estimate = (await vo2MaxEstimate.Execute(new GetVo2MaxEstimateInput(today), ct)).Estimate;
        var minutes = (await activeMinutes.Execute(new GetActiveMinutesInput(days[0], today), ct)).Days.ToDictionary(d => d.Date, d => d.Guideline);
        return new OverviewHealth(
            [.. days.Select(d => data.Sleep.Where(s => s.Date == d).ToList() is { Count: > 0 } s ? (int?)s.Sum(x => x.AsleepMin) : null)],
            [.. days.Select(d => data.Heart.FirstOrDefault(h => h.Date == d)?.HrvRmssdMs)],
            [.. days.Select(d => data.Heart.FirstOrDefault(h => h.Date == d)?.RestingHr)],
            [.. days.Select(d => data.Activity.FirstOrDefault(a => a.Date == d)?.Steps)],
            [.. days.Select(d => data.HeartRate.FirstOrDefault(h => h.Date == d)?.AvgBpm)],
            [.. Enumerable.Range(0, Vo2Days).Select(i => data.Heart.FirstOrDefault(h => h.Date == today.AddDays(i - Vo2Days + 1))?.Vo2Max)],
            [.. days.Select(d => data.Heart.FirstOrDefault(h => h.Date == d)?.SpO2Pct)],
            [.. days.Select(d => data.Heart.FirstOrDefault(h => h.Date == d)?.RespiratoryRate)],
            [.. days.Select(d => Stages(data.Sleep.Where(s => s.Date == d).ToList()))],
            estimate,
            [.. days.Select(d => minutes.TryGetValue(d, out var m) ? (int?)m : null)]);
    }

    private static OverviewSleepStages? Stages(IReadOnlyList<SleepSessionData> night) =>
        night.Any(s => s.DeepMin != null || s.LightMin != null || s.RemMin != null)
            ? new OverviewSleepStages(night.Sum(s => s.DeepMin ?? 0), night.Sum(s => s.LightMin ?? 0), night.Sum(s => s.RemMin ?? 0))
            : null;

    private async Task<OverviewFood> Food(DateOnly today, CancellationToken ct)
    {
        var days = (await foodDays.Execute(new GetFoodDaysInput(today.AddDays(-(Days - 1)), Days), ct)).Days;
        var targets = days.Count > 0 ? days[^1].Targets : null;
        return new OverviewFood(
            [.. days.Select(d => new OverviewFoodDay(d.Entries > 0, d.Totals.Kcal, d.Totals.ProteinG, d.Totals.FatG, d.Totals.CarbsG))],
            targets?.Kcal, targets?.ProteinG);
    }

    private async Task<OverviewExpenditure?> Expenditure(DateOnly today, CancellationToken ct)
    {
        var e = (await expenditure.Execute(new GetExpenditureInput(today, WeekCount), ct)).Expenditure;
        if (e?.Kcal is not { } kcal) return null;
        return new OverviewExpenditure(
            kcal,
            [.. e.Weeks.Select(w => w.ExpenditureKcal)],
            [.. e.Weeks.Select(w => w.IntakeKcal is { } i && w.ExpenditureKcal is { } x && w.CompleteDays > 0 ? (int?)(i - x) : null)]);
    }
}

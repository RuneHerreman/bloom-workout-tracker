using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Body;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using UnitTests.Application.Exercises;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;
using UnitTests.Application.Users;

namespace UnitTests.Application.Insights;

/// <summary>The Insights index in one call: what the tiles draw, and nothing for what is switched off.</summary>
public sealed class GetInsightsOverviewTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private static readonly Guid Bench = Guid.NewGuid();
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
    private readonly FakeTrainingSetsQuery _sets = new();

    private async Task<GetInsightsOverviewOutput> Get(PreferenceChanges? changes = null)
    {
        if (changes is not null) _user.UpdatePreferences(changes);
        await UserRepository.Save(_user);
        var me = StubCurrentUser.With(_user.Id);
        var exercises = new MockSearchExerciseCatalogQuery([new ExerciseData { Id = Bench, Name = "Bench press", Type = "Strength", TargetMuscles = [new("Chest")] }]);
        var users = new MockFindUsersQuery([new UserData { Id = _user.Id.Value, ActiveDays = 3 }]);
        var useCase = new GetInsightsOverview(
            UnitOfWork, me,
            new GetTrainingSeries(me, _sets, users),
            new GetLiftSeries(me, _sets, exercises),
            new GetMuscleSeries(me, _sets, exercises),
            new GetCardioSeries(me, _sets, exercises),
            new GetTrainingLoad(UnitOfWork, me, new FakeTrainingSessionsQuery(), new TrainingLoadOptions()),
            new Bloom.Application.Body.ListBodyMeasurements(UnitOfWork, me),
            new Bloom.Application.Routes.GetBestEfforts(UnitOfWork, me),
            new Bloom.Application.Health.GetHealthData(UnitOfWork, me),
            new Bloom.Application.Health.GetActiveMinutes(UnitOfWork, me, new FakeEnergyWorkoutsQuery()),
            new Bloom.Application.Nutrition.GetFoodDays(UnitOfWork, me, new FakeTrainingDaysQuery()),
            new Bloom.Application.Nutrition.GetExpenditure(UnitOfWork, me),
            new GetVo2MaxEstimate(UnitOfWork, me));
        return await useCase.Execute(new GetInsightsOverviewInput(Today));
    }

    private void Lift(DateOnly date, decimal kg) =>
        _sets.Sets.Add(new TrainingSetData(Guid.NewGuid(), date.ToDateTime(new TimeOnly(18, 0), DateTimeKind.Utc), Bench, ExerciseType.Strength, null,
            5, 2, new WeightData { Value = kg }, null, null));

    private Task Weigh(int daysAgo, decimal kg, decimal? fat = null) =>
        BodyMeasurementRepository.Save(BodyMeasurement.Create(_user.Id, Today.AddDays(-daysAgo), kg, fat, BodyMeasurementSource.Manual));

    [Fact]
    public async Task Gives_eight_weeks_of_training_the_lift_and_the_muscles()
    {
        Lift(Today.AddDays(-1), 100);
        Lift(Today.AddDays(-8), 95);
        Lift(Today.AddDays(-200), 90);

        var o = (await Get()).Training;

        Assert.Equal(8, o.Weeks.Count);
        Assert.Equal(1, o.Weeks[^1].Workouts);
        Assert.Equal(6, o.MonthlyRecords.Count);
        Assert.Equal("Bench press", o.Lift!.Name);
        Assert.Equal("Chest", o.Muscles[0].Muscle);
        Assert.Equal(3, o.WeeklyGoal);
    }

    [Fact]
    public async Task Body_has_the_trend_over_all_weigh_ins_but_only_the_last_month_and_twelve_body_fat_readings()
    {
        await Weigh(200, 90m);
        for (var ago = 29; ago >= 0; ago--) await Weigh(ago, 80m, 20m + ago / 10m);

        var b = (await Get()).Body;

        Assert.Equal(30, b.WeightLine.Count);
        Assert.Equal(30, b.WeightDots.Count);
        Assert.Equal(12, b.BodyFat.Count);
        Assert.InRange(b.TrendKg!.Value, 80m, 81m);
    }

    [Fact]
    public async Task Without_weigh_ins_the_trend_is_null()
    {
        Assert.Null((await Get()).Body.TrendKg);
    }

    [Fact]
    public async Task Health_is_seven_days_with_nulls_for_days_without_a_reading()
    {
        await HeartMetricsRepository.Save(HeartMetrics.Create(_user.Id, Today, HealthDataSource.Oura, "h", 52, 64m, spO2Pct: 97m, respiratoryRate: 14m, vo2Max: 48m));

        var h = (await Get()).Health!;

        Assert.Equal(7, h.Hrv.Count);
        Assert.Equal(64m, h.Hrv[^1]);
        Assert.Equal(52, h.RestingHr[^1]);
        Assert.Equal((97m, 14m, 48m), (h.SpO2[^1]!.Value, h.Respiratory[^1]!.Value, h.Vo2Max[^1]!.Value));
        Assert.Equal(7, h.HeartRate.Count);
        Assert.All(h.Hrv.Take(6), v => Assert.Null(v));
    }

    [Fact]
    public async Task Sleep_comes_with_its_stages_per_night_when_the_source_has_them()
    {
        var wake = Today.ToDateTime(new TimeOnly(6, 0), DateTimeKind.Utc);
        await SleepSessionRepository.Save(SleepSession.Create(_user.Id, HealthDataSource.GoogleHealth, "staged", wake.AddHours(-8), wake, 0, 420,
            awakeMin: 30, lightMin: 250, deepMin: 80, remMin: 90));
        await SleepSessionRepository.Save(SleepSession.Create(_user.Id, HealthDataSource.GoogleHealth, "plain", wake.AddDays(-1).AddHours(-7), wake.AddDays(-1), 0, 400));

        var h = (await Get()).Health!;

        Assert.Equal(new OverviewSleepStages(80, 250, 90), h.SleepStages[^1]);
        Assert.Null(h.SleepStages[^2]);
        Assert.Equal(400, h.SleepMin[^2]);
    }

    [Fact]
    public async Task Food_is_seven_days_and_the_expenditure_estimate_comes_with_it()
    {
        var o = await Get();

        Assert.Equal(7, o.Food!.Days.Count);
        Assert.All(o.Food.Days, d => Assert.False(d.Logged));
        Assert.NotNull(o.Expenditure);
        Assert.Equal(8, o.Expenditure.Weekly.Count);
    }

    [Fact]
    public async Task Sections_whose_module_is_off_are_null()
    {
        var o = await Get(new PreferenceChanges { NutritionModule = false, HealthDataModule = false, CardioModule = false, TrainingScienceModule = false });

        Assert.Null(o.Food);
        Assert.Null(o.Expenditure);
        Assert.Null(o.Health);
        Assert.Null(o.Cardio);
        Assert.Null(o.LoadFitness);
        Assert.NotNull(o.Training);
        Assert.NotNull(o.Body);
    }

    [Fact]
    public async Task The_expenditure_estimate_setting_alone_switches_off_only_expenditure()
    {
        var o = await Get(new PreferenceChanges { ExpenditureEstimate = false });

        Assert.Null(o.Expenditure);
        Assert.NotNull(o.Food);
    }
}

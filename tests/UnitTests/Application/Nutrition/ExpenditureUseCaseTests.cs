using Bloom.Application.Nutrition;
using Bloom.Domain.Body;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>Reading, storing and recalculating the expenditure estimate (#110), and its setting.</summary>
public sealed class ExpenditureUseCaseTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 6); // a Sunday
    private static readonly DateTime Now = new(2026, 12, 6, 3, 0, 0, DateTimeKind.Utc);

    private async Task<User> SeedUser()
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        user.SetSex(Sex.Male);
        await UserRepository.Save(user);
        return user;
    }

    private async Task Eat(User user, int days, decimal kcal, FoodDayStatus status = FoodDayStatus.Complete)
    {
        for (var i = 0; i < days; i++)
        {
            var day = FoodDay.Create(user.Id, Today.AddDays(-i));
            day.QuickAdd(null, "Food", Nutrients.Create(kcal, 100, 300, 80));
            day.SetStatus(status);
            await FoodDayRepository.Save(day);
        }
    }

    private async Task Weigh(User user, int days, Func<int, decimal> kg)
    {
        for (var i = 0; i < days; i++)
            await BodyMeasurementRepository.Save(BodyMeasurement.Create(user.Id, Today.AddDays(-i), kg(i), null, BodyMeasurementSource.Manual));
    }

    private GetExpenditure Get(User user) => new(UnitOfWork, StubCurrentUser.With(user.Id));
    private RecalculateExpenditure Job() => new(UnitOfWork, CreateLogger<RecalculateExpenditure>());

    [Fact]
    public async Task With_under_a_week_of_logging_it_shows_the_formula_and_says_why()
    {
        var user = await SeedUser();
        await Eat(user, 3, 2_500);

        var e = (await Get(user).Execute(new GetExpenditureInput(Today, 12))).Expenditure!;

        Assert.Equal("Formula", e.Quality);
        Assert.Equal(Expenditure.NeedsLogging, e.Reason);
        Assert.Equal(e.FormulaKcal, e.Kcal);
        // Mifflin-St Jeor for 80 kg, 180 cm, 36, male = 1750; no workouts logged, 3 active days = moderate (1.55).
        Assert.Equal(2_710, e.FormulaKcal);
    }

    [Fact]
    public async Task Without_height_and_birth_date_it_says_what_is_missing_and_guesses_nothing()
    {
        var user = User.Register("new@example.com", "hash");
        await UserRepository.Save(user);
        await Eat(user, 3, 2_500);

        var e = (await Get(user).Execute(new GetExpenditureInput(Today, 12))).Expenditure!;

        Assert.Equal(["weight", "height", "birthDate"], e.Missing);
        Assert.Null(e.Kcal);
        Assert.Null(e.FormulaKcal);
        Assert.All(e.Weeks, w => Assert.Null(w.ExpenditureKcal));

        await Weigh(user, 1, _ => 80m);
        Assert.Equal(["height", "birthDate"], (await Get(user).Execute(new GetExpenditureInput(Today, 12))).Expenditure!.Missing);
    }

    [Fact]
    public async Task With_four_weeks_of_data_it_follows_intake_and_trend_and_charts_them_by_week()
    {
        var user = await SeedUser();
        await Eat(user, 28, 2_500);
        await Weigh(user, 28, i => 80m + 0.5m / 7 * i); // counting back from today: falling half a kilo a week

        var e = (await Get(user).Execute(new GetExpenditureInput(Today, 12))).Expenditure!;

        Assert.Equal("High", e.Quality);
        Assert.Null(e.Reason);
        Assert.InRange(e.Kcal!.Value, 2_950, 3_150);
        Assert.Equal(12, e.Weeks.Count);
        Assert.Equal(new DateOnly(2026, 11, 30), e.Weeks[^1].WeekStart);
        Assert.Equal(2_500, e.Weeks[^1].IntakeKcal);
        Assert.Equal(7, e.Weeks[^1].CompleteDays);
        Assert.NotNull(e.Weeks[^1].ExpenditureKcal);
        Assert.True(e.Weeks[^1].TrendKg < e.Weeks[^2].TrendKg);
        Assert.Null(e.Weeks[0].IntakeKcal);
        Assert.Null(e.Weeks[0].TrendKg);
    }

    [Fact]
    public async Task After_a_MacroFactor_import_it_starts_there_and_charts_its_weeks()
    {
        var user = await SeedUser();
        await Eat(user, 3, 2_500);
        var history = ExpenditureHistory.Create(user.Id);
        history.SetImported([ // two days in the week of 23 November, none in the week of 16 November
            ImportedExpenditure.Create(new DateOnly(2026, 11, 28), 2_880), ImportedExpenditure.Create(new DateOnly(2026, 11, 29), 2_900),
            ImportedExpenditure.Create(new DateOnly(2026, 11, 10), 2_700)]);
        await ExpenditureHistoryRepository.Save(history);

        var e = (await Get(user).Execute(new GetExpenditureInput(Today, 4))).Expenditure!;

        Assert.Equal((2_900, "Imported"), (e.Kcal, e.Quality));
        Assert.Equal([2_700, null, 2_890, null], e.Weeks.Select(w => w.ImportedKcal));

        await Job().Process(Now, 50, default);
        Assert.Equal(EstimateQuality.Imported, history.Estimates[^1].Quality);
    }

    [Fact]
    public async Task Switched_off_it_is_not_worked_out()
    {
        var user = await SeedUser();
        user.UpdatePreferences(new PreferenceChanges { ExpenditureEstimate = false });
        await Eat(user, 10, 2_500);

        Assert.Null((await Get(user).Execute(new GetExpenditureInput(Today, 12))).Expenditure);
    }

    [Fact]
    public async Task Logging_food_marks_the_estimates_stale_and_the_job_stores_them()
    {
        var user = await SeedUser();
        await new LogFoodEntry(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<LogFoodEntry>())
            .Execute(new LogFoodEntryInput(Today, Name: "Lunch", Nutrients: new NutrientsData(700, 30, 80, 20)));
        Assert.True(ExpenditureHistoryRepository.All.Single().IsStale);

        Assert.Equal(1, await Job().Process(Now, 50, default));

        var history = ExpenditureHistoryRepository.All.Single();
        Assert.False(history.IsStale);
        Assert.Equal(Now, history.CalculatedAt);
        Assert.Equal(Today, history.Estimates[^1].Date);
        Assert.Equal(EstimateQuality.Formula, history.Estimates[^1].Quality);
        Assert.Equal(0, await Job().Process(Now.AddHours(1), 50, default)); // nothing changed since
        Assert.Equal(1, await Job().Process(Now.AddDays(1), 50, default));  // the nightly run
    }

    [Fact]
    public async Task Logging_a_weigh_in_marks_the_estimates_stale()
    {
        var user = await SeedUser();
        await new Bloom.Application.Body.LogBodyMeasurement(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<Bloom.Application.Body.LogBodyMeasurement>())
            .Execute(new Bloom.Application.Body.LogBodyMeasurementInput(Today, 79.5m, null));

        Assert.True(ExpenditureHistoryRepository.All.Single().IsStale);
    }

    [Fact]
    public async Task The_job_picks_up_users_with_food_but_no_estimates_yet()
    {
        var user = await SeedUser();
        await Eat(user, 10, 2_400);

        Assert.Equal(1, await Job().Process(Now, 50, default));
        Assert.Equal(10, ExpenditureHistoryRepository.All.Single().Estimates.Count);
    }

    [Fact]
    public async Task Switched_off_the_job_does_no_work_and_keeps_what_was_stored()
    {
        var user = await SeedUser();
        await Eat(user, 10, 2_400);
        await Job().Process(Now, 50, default);
        var stored = ExpenditureHistoryRepository.All.Single().Estimates.ToList();

        user.UpdatePreferences(new PreferenceChanges { ExpenditureEstimate = false });
        await ExpenditureSync.MarkStale(UnitOfWork, user.Id); // as logging food would

        Assert.Equal(0, await Job().Process(Now.AddDays(1), 50, default));
        Assert.Equal(stored, ExpenditureHistoryRepository.All.Single().Estimates);

        user.UpdatePreferences(new PreferenceChanges { ExpenditureEstimate = true });
        Assert.Equal(1, await Job().Process(Now.AddDays(1), 50, default));
    }
}

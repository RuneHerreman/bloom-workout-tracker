using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>The weekly check-in (#111): the job, answering it, target history, email and the setting.</summary>
public sealed class WeeklyCheckInTests : ApplicationTestBase
{
    private static readonly DateOnly Monday = new(2026, 12, 7);
    private static readonly DateTime Now = new(2026, 12, 7, 6, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime GoalSet = new(2026, 11, 1, 0, 0, 0, DateTimeKind.Utc);

    private sealed class FixedTime(DateTime now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(now, TimeSpan.Zero);
    }

    private sealed class FixedLinks(string? baseUrl) : IAppLinks
    {
        public bool IsConfigured => baseUrl is not null;
        public string? ConnectedApps() => null;
        public string? YearInReview(int year) => null;
        public string? PasswordReset(string secret) => null;
        public string? WeeklyReview() => null;
        public string? Unsubscribe(string token) => null;
        public string? Food() => baseUrl is null ? null : $"{baseUrl}/food";
    }

    private readonly TestLogger<RunWeeklyCheckIns> _jobLogger = new();

    /// <summary>
    /// 80 kg, 180 cm, 36, male, 3 active days and nothing logged: the expenditure is the formula, 1750 × 1.55 ≈ 2710.
    /// </summary>
    private async Task<User> SeedUser(PreferenceChanges? preferences = null)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        user.SetSex(Sex.Male);
        if (preferences is not null) user.UpdatePreferences(preferences);
        await UserRepository.Save(user);
        return user;
    }

    private async Task<NutritionGoal> SetGoal(User user, WeightGoal goal = WeightGoal.Maintain, decimal rate = 0, DayOfWeek day = DayOfWeek.Monday)
    {
        var g = NutritionGoal.Create(user.Id, goal, rate, 1.8m, MacroSplit.Balanced, day, GoalSet);
        await NutritionGoalRepository.Save(g);
        return g;
    }

    private async Task SetTargets(User user, int kcal) =>
        await NutritionTargetsRepository.Save(NutritionTargets.Create(user.Id, new DateOnly(2026, 11, 1), kcal, 150, 300, 70));

    private RunWeeklyCheckIns Job(IEmailSender? sender = null, string? baseUrl = "https://bloom.example.test") =>
        new(UnitOfWork, sender ?? new FakeEmailSender(), new FixedLinks(baseUrl), new FixedTime(Now), _jobLogger);

    private AcceptCheckIn Accept(User user) => new(UnitOfWork, StubCurrentUser.With(user.Id), new FakeTrainingDaysQuery(), new FixedTime(Now));
    private GetWeeklyCheckIn Get(User user) => new(UnitOfWork, StubCurrentUser.With(user.Id));

    [Fact]
    public async Task Without_height_and_birth_date_there_is_no_check_in_and_asking_for_one_says_why()
    {
        var user = User.Register("new@example.com", "hash");
        await UserRepository.Save(user);
        await SetGoal(user);

        Assert.Equal(0, await Job().Process(Now, CancellationToken.None));
        Assert.Empty(CheckInRepository.All);

        var ex = await Assert.ThrowsAsync<CheckInConflictException>(
            () => new RunCheckIn(UnitOfWork, StubCurrentUser.With(user.Id), new FixedTime(Now)).Execute(new RunCheckInInput(Monday)));
        Assert.Contains("height", ex.Message);
    }

    [Fact]
    public async Task On_the_check_in_day_it_suggests_targets_from_the_expenditure_and_goal()
    {
        var user = await SeedUser();
        await SetGoal(user);
        await SetTargets(user, 2400);

        Assert.Equal(1, await Job().Process(Now, CancellationToken.None));

        var checkIn = Assert.Single(CheckInRepository.All);
        Assert.Equal(Monday, checkIn.WeekStart);
        Assert.Equal(2710, checkIn.Kcal); // first check-in after setting the goal: no weekly limit
        Assert.Equal(2400, checkIn.PreviousKcal);
        Assert.Equal(CheckInStatus.Pending, checkIn.Status);
    }

    [Fact]
    public async Task Before_the_check_in_day_nothing_happens()
    {
        var user = await SeedUser();
        await SetGoal(user, day: DayOfWeek.Wednesday);

        Assert.Equal(0, await Job().Process(Now, CancellationToken.None));
        Assert.Empty(CheckInRepository.All);
    }

    [Fact]
    public async Task Running_twice_for_the_same_week_makes_one_check_in()
    {
        var user = await SeedUser();
        await SetGoal(user);
        var job = Job();

        await job.Process(Now, CancellationToken.None);
        await job.Process(Now.AddHours(1), CancellationToken.None);
        await job.Process(Now.AddDays(3), CancellationToken.None);

        Assert.Single(CheckInRepository.All);
    }

    [Fact]
    public async Task A_normal_week_moves_at_most_150_kcal_but_a_changed_goal_moves_freely()
    {
        var user = await SeedUser();
        // Losing 0.25 %/week: 2710 − 220 ≈ 2490, which is 390 above the current 2100.
        var goal = await SetGoal(user, WeightGoal.Lose, 0.25m);
        await SetTargets(user, 2100);
        var lastWeek = CheckIn.Create(user.Id, Monday.AddDays(-7), Now.AddDays(-7),
            new CheckInSuggestion(2500, 2100, 2100, 150, 230, 70, false, false));
        lastWeek.Skip(Now.AddDays(-7));
        await CheckInRepository.Save(lastWeek);

        await Job().Process(Now, CancellationToken.None);
        var limited = CheckInRepository.All.Single(c => c.WeekStart == Monday);
        Assert.True(limited.Limited);
        Assert.Equal(2250, limited.Kcal);

        // Changing the goal lifts the limit for the next check-in.
        goal.Change(WeightGoal.Maintain, 0, 1.8m, MacroSplit.Balanced, DayOfWeek.Monday, Now.AddHours(1));
        var again = await new RunCheckIn(UnitOfWork, StubCurrentUser.With(user.Id), new FixedTime(Now.AddHours(2)))
            .Execute(new RunCheckInInput(Monday));
        Assert.False(again.CheckIn.Limited);
        Assert.Equal(2710, again.CheckIn.Kcal);
        Assert.Single(CheckInRepository.All, c => c.WeekStart == Monday);
    }

    [Fact]
    public async Task Accepting_changes_today_and_later_and_earlier_days_keep_their_targets()
    {
        var user = await SeedUser();
        await SetGoal(user);
        await SetTargets(user, 2400);
        await Job().Process(Now, CancellationToken.None);
        var pending = (await Get(user).Execute(new GetWeeklyCheckInInput())).CheckIn!;

        var accepted = await Accept(user).Execute(new AcceptCheckInInput(pending.Id, Monday, null));

        Assert.Equal(pending.Kcal, accepted.Targets.Kcal);
        var targets = NutritionTargetsRepository.All.Single();
        Assert.Equal(2400, targets.On(Monday.AddDays(-1))!.Kcal);
        Assert.Equal(pending.Kcal, targets.On(Monday)!.Kcal);
        Assert.Equal(pending.Kcal, targets.On(Monday.AddDays(5))!.Kcal);
        Assert.Null((await Get(user).Execute(new GetWeeklyCheckInInput())).CheckIn);
        await Assert.ThrowsAsync<CheckInConflictException>(() => Accept(user).Execute(new AcceptCheckInInput(pending.Id, Monday, null)));
    }

    [Fact]
    public async Task Accepting_with_edits_uses_the_edited_values()
    {
        var user = await SeedUser();
        await SetGoal(user);
        await Job().Process(Now, CancellationToken.None);
        var pending = (await Get(user).Execute(new GetWeeklyCheckInInput())).CheckIn!;

        var accepted = await Accept(user).Execute(new AcceptCheckInInput(pending.Id, Monday, new NutritionTargetsInput(2600, 160, 300, 80)));

        Assert.Equal(new NutritionTargetsData(Monday, 2600, 160, 300, 80), accepted.Targets);
    }

    [Fact]
    public async Task Skipping_keeps_the_targets()
    {
        var user = await SeedUser();
        await SetGoal(user);
        await SetTargets(user, 2400);
        await Job().Process(Now, CancellationToken.None);
        var pending = (await Get(user).Execute(new GetWeeklyCheckInInput())).CheckIn!;

        await new SkipCheckIn(UnitOfWork, StubCurrentUser.With(user.Id), new FixedTime(Now)).Execute(new SkipCheckInInput(pending.Id));

        Assert.Equal(2400, NutritionTargetsRepository.All.Single().Current.Kcal);
        Assert.Equal(CheckInStatus.Skipped, CheckInRepository.All.Single().Status);
    }

    [Fact]
    public async Task Someone_else_cannot_answer_your_check_in()
    {
        var user = await SeedUser();
        await SetGoal(user);
        await Job().Process(Now, CancellationToken.None);
        var id = CheckInRepository.All.Single().Id.Value;
        var other = User.Create("bob@example.com", "bob", "hash", "Bob", "B", 70m, 175, 3, new DateOnly(1990, 1, 1));
        await UserRepository.Save(other);

        await Assert.ThrowsAsync<CheckInNotFoundException>(() => Accept(other).Execute(new AcceptCheckInInput(id, Monday, null)));
    }

    [Fact]
    public async Task With_the_email_on_a_mail_with_a_link_goes_out()
    {
        var user = await SeedUser(new PreferenceChanges { CheckInEmail = true });
        await SetGoal(user);
        var sender = new FakeEmailSender();

        await Job(sender).Process(Now, CancellationToken.None);

        var mail = Assert.Single(sender.Sent);
        Assert.Equal("user@example.com", mail.To);
        Assert.Contains("https://bloom.example.test/food", mail.HtmlBody, StringComparison.Ordinal);
        Assert.Contains("2,710", mail.TextBody, StringComparison.Ordinal);
    }

    [Fact]
    public async Task With_the_email_on_and_email_not_configured_it_warns_and_still_creates_the_check_in()
    {
        var user = await SeedUser(new PreferenceChanges { CheckInEmail = true });
        await SetGoal(user);

        await Job(new FakeEmailSender(configured: false)).Process(Now, CancellationToken.None);

        Assert.Single(CheckInRepository.All);
        Assert.Contains(_jobLogger.LoggedMessages, m => m.Contains("email isn't configured", StringComparison.Ordinal));
    }

    [Fact]
    public async Task With_the_email_off_nothing_is_mailed()
    {
        var user = await SeedUser();
        await SetGoal(user);
        var sender = new FakeEmailSender();

        await Job(sender).Process(Now, CancellationToken.None);

        Assert.Single(CheckInRepository.All);
        Assert.Empty(sender.Sent);
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task Switched_off_it_is_hidden_does_no_work_and_keeps_the_data(bool nutrition, bool checkIn)
    {
        var user = await SeedUser();
        await SetGoal(user);
        await Job().Process(Now.AddDays(-7), CancellationToken.None); // last week's, made while it was on
        user.UpdatePreferences(new PreferenceChanges { NutritionModule = nutrition, WeeklyCheckIn = checkIn });

        Assert.Equal(0, await Job().Process(Now, CancellationToken.None));
        Assert.Single(CheckInRepository.All);
        Assert.Equal(new GetWeeklyCheckInOutput(false, null, null), await Get(user).Execute(new GetWeeklyCheckInInput()));
        await Assert.ThrowsAsync<CheckInConflictException>(() =>
            new RunCheckIn(UnitOfWork, StubCurrentUser.With(user.Id), new FixedTime(Now)).Execute(new RunCheckInInput(Monday)));

        user.UpdatePreferences(new PreferenceChanges { NutritionModule = true, WeeklyCheckIn = true });
        var back = await Get(user).Execute(new GetWeeklyCheckInInput());
        Assert.True(back.Enabled);
        Assert.NotNull(back.Goal);
        Assert.NotNull(back.CheckIn);
    }

    [Fact]
    public async Task Check_in_now_needs_a_goal()
    {
        var user = await SeedUser();
        await Assert.ThrowsAsync<CheckInConflictException>(() =>
            new RunCheckIn(UnitOfWork, StubCurrentUser.With(user.Id), new FixedTime(Now)).Execute(new RunCheckInInput(Monday)));
    }

    [Fact]
    public async Task Setting_a_goal_checks_the_values()
    {
        var user = await SeedUser();
        var set = new SetNutritionGoal(UnitOfWork, StubCurrentUser.With(user.Id), new FakeTrainingDaysQuery(), new FixedTime(Now), CreateLogger<SetNutritionGoal>());

        await Assert.ThrowsAsync<InvalidNutritionException>(() => set.Execute(new SetNutritionGoalInput("Lose", 3m, 2m, "Balanced", "Monday")));
        await Assert.ThrowsAsync<InvalidNutritionException>(() => set.Execute(new SetNutritionGoalInput("Shrink", 0.5m, 2m, "Balanced", "Monday")));

        var saved = await set.Execute(new SetNutritionGoalInput("lose", 0.5m, 2.2m, "LowCarb", "Sunday"));
        Assert.Equal(new NutritionGoalData("Lose", 0.5m, 2.2m, "LowCarb", "Sunday"), saved.Goal);
    }
}

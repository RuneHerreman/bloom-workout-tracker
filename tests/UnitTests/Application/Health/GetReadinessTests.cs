using Bloom.Application.Health;
using Bloom.Application.SickDays;
using Bloom.Domain.Health;
using Bloom.Domain.SickDays;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Health;

public sealed class GetReadinessTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);

    private async Task<User> SeedUser(PreferenceChanges? preferences = null)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        if (preferences is not null) user.UpdatePreferences(preferences);
        await UserRepository.Save(user);
        return user;
    }

    /// <param name="hrv">By days ago; null = no reading.</param>
    private async Task Heart(User user, HealthDataSource source, int days, Func<int, decimal?> hrv, Func<int, int?>? rhr = null)
    {
        for (var ago = days - 1; ago >= 0; ago--)
            if (hrv(ago) is not null || rhr?.Invoke(ago) is not null)
                await HeartMetricsRepository.Save(HeartMetrics.Create(user.Id, Today.AddDays(-ago), source, $"{source}-{ago}", rhr?.Invoke(ago), hrv(ago)));
    }

    private async Task Nights(User user, int days, Func<int, int> asleep)
    {
        for (var ago = days - 1; ago >= 0; ago--)
        {
            var end = Today.AddDays(-ago).ToDateTime(new TimeOnly(7, 0), DateTimeKind.Utc);
            await SleepSessionRepository.Save(SleepSession.Create(user.Id, HealthDataSource.Oura, $"n{ago}", end.AddHours(-9), end, 0, asleep(ago)));
        }
    }

    private Task<GetReadinessOutput> Output(User user) =>
        new GetReadiness(UnitOfWork, StubCurrentUser.With(user.Id), new ReadinessOptions()).Execute(new GetReadinessInput(Today));

    private async Task<ReadinessData?> Get(User user) => (await Output(user)).Readiness;

    /// <summary>40 usual nights, then resting heart rate and breathing rate high on the last two; <paramref name="ago"/> shifts them.</summary>
    private async Task UnusualHeart(User user, int ago = 0)
    {
        for (var day = 41; day >= ago; day--)
        {
            var high = day < ago + 2;
            await HeartMetricsRepository.Save(HeartMetrics.Create(user.Id, Today.AddDays(-day), HealthDataSource.Oura, $"u-{day}",
                restingHr: high ? 62 : 50 + day % 3, respiratoryRate: high ? 18m : 14m + day % 3 * 0.2m));
        }
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)] // Today's night isn't in yet: the two up to yesterday.
    public async Task Two_unusual_nights_are_reported_when_switched_on_even_without_readiness(int ago)
    {
        var user = await SeedUser(new PreferenceChanges { UnusualNights = true, ReadinessCard = false });
        await UnusualHeart(user, ago);

        var output = await Output(user);

        Assert.Null(output.Readiness);
        Assert.Equal(["RestingHr", "RespiratoryRate"], output.UnusualNights!.Signals);
    }

    [Fact]
    public async Task Unusual_nights_are_off_by_default_and_without_health_data()
    {
        var user = await SeedUser();
        await UnusualHeart(user);
        Assert.Null((await Output(user)).UnusualNights);

        user.UpdatePreferences(new PreferenceChanges { UnusualNights = true, HealthDataModule = false });
        await UserRepository.Save(user);
        Assert.Null((await Output(user)).UnusualNights);
    }

    private Task SickDays(User user, int from, int? to) =>
        SickPeriodRepository.Save(SickPeriod.Create(user.Id, Today.AddDays(-from), to is { } t ? Today.AddDays(-t) : null));

    private static PreferenceChanges Asking => new() { UnusualNights = true, AskAboutSickDays = true };

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    public async Task Unusual_nights_ask_about_sick_days_once_until_there_are_new_ones(int ago)
    {
        var user = await SeedUser(Asking);
        await UnusualHeart(user, ago);
        Assert.Equal(Today.AddDays(-ago - 1), (await Output(user)).AskAboutSickDays);

        await new AnswerSickQuestion(UnitOfWork, StubCurrentUser.With(user.Id)).Execute(new AnswerSickQuestionInput(Today));
        var after = await Output(user);
        Assert.Null(after.AskAboutSickDays);
        Assert.NotNull(after.UnusualNights);
    }

    [Fact]
    public async Task An_older_answer_does_not_stop_the_question_but_marked_days_do()
    {
        var user = await SeedUser(Asking);
        await UnusualHeart(user);
        user.AnswerSickQuestion(Today.AddDays(-2));
        Assert.NotNull((await Output(user)).AskAboutSickDays);

        await SickDays(user, 1, null);
        Assert.Null((await Output(user)).AskAboutSickDays);
    }

    [Theory]
    [InlineData(false, true, true)]
    [InlineData(true, false, true)]
    [InlineData(true, true, false)]
    public async Task The_question_needs_the_prompt_unusual_nights_and_sick_days(bool prompt, bool nights, bool sickDays)
    {
        var user = await SeedUser(new PreferenceChanges { AskAboutSickDays = prompt, UnusualNights = nights, SickDaysModule = sickDays });
        await UnusualHeart(user);
        Assert.Null((await Output(user)).AskAboutSickDays);
    }

    [Fact]
    public async Task Sick_nights_are_no_part_of_what_is_usual()
    {
        // A month of high nights, for whatever reason, makes two more look usual.
        var user = await SeedUser(Asking);
        for (var day = 74; day >= 0; day--)
        {
            var high = day < 2 || day is >= 10 and < 40;
            await HeartMetricsRepository.Save(HeartMetrics.Create(user.Id, Today.AddDays(-day), HealthDataSource.Oura, $"s-{day}",
                restingHr: high ? 62 : 50 + day % 3, respiratoryRate: high ? 18m : 14m + day % 3 * 0.2m));
        }
        Assert.Null((await Output(user)).UnusualNights);

        await SickDays(user, 39, 10);
        Assert.NotNull((await Output(user)).UnusualNights);
    }

    [Fact]
    public async Task Sick_days_are_left_out_of_the_baseline_but_not_of_this_week()
    {
        var user = await SeedUser();
        await Heart(user, HealthDataSource.Oura, 60, ago => ago < 7 ? 52 : ago is >= 20 and < 34 ? 30 : Hrv(ago));
        Assert.Equal("Within", Signal((await Get(user))!, "Hrv").State);

        await SickDays(user, 33, 20);
        var hrv = Signal((await Get(user))!, "Hrv");
        Assert.Equal(("Below", 52.0), (hrv.State, hrv.WeekMean!.Value));

        // Sick now: this week is still what is judged.
        await SickDays(user, 6, null);
        Assert.Equal(hrv, Signal((await Get(user))!, "Hrv"));
    }

    private static ReadinessSignalData Signal(ReadinessData r, string key) => r.Signals.Single(s => s.Signal == key);

    private static decimal? Hrv(int ago) => 60 + ago % 7 - 3;

    [Fact]
    public async Task A_low_hrv_week_is_below_normal_and_says_by_how_much()
    {
        var user = await SeedUser();
        await Heart(user, HealthDataSource.Oura, 60, ago => ago < 7 ? 48 : Hrv(ago));

        var r = (await Get(user))!;

        var hrv = Signal(r, "Hrv");
        Assert.Equal(("Below", "Stable", 48.0), (hrv.State, hrv.Baseline, hrv.WeekMean!.Value));
        Assert.Equal("Reduced", r.State);
        Assert.Matches(@"^HRV is 20% below your normal: 48 ms over the last 7 days \(normal \d+ ms to \d+ ms\)\.$", Assert.Single(r.Reasons));
    }

    [Fact]
    public async Task Two_signals_off_is_low_and_a_higher_resting_heart_rate_is_the_bad_side()
    {
        var user = await SeedUser();
        await Heart(user, HealthDataSource.Oura, 60, Hrv, ago => ago < 7 ? 58 : 50);
        await Nights(user, 60, ago => ago < 7 ? 340 : 450);

        var r = (await Get(user))!;

        Assert.Equal("Low", r.State);
        Assert.Equal(("Within", "Above", "Below"), (Signal(r, "Hrv").State, Signal(r, "RestingHr").State, Signal(r, "Sleep").State));
        Assert.Contains("Last night: 5 h 40 min.", Signal(r, "Sleep").Reason);
        Assert.Equal(2, r.Reasons.Count);
    }

    [Fact]
    public async Task A_lower_resting_heart_rate_is_nothing_to_worry_about()
    {
        var user = await SeedUser();
        await Heart(user, HealthDataSource.Oura, 60, Hrv, ago => ago < 7 ? 45 : 50);

        var r = (await Get(user))!;

        Assert.Equal(("Below", "Normal"), (Signal(r, "RestingHr").State, r.State));
    }

    [Fact]
    public async Task Each_source_has_its_own_baseline_and_the_preferred_one_is_used()
    {
        var user = await SeedUser();
        // Garmin reads much higher than Oura: mixed into one baseline, either would look off.
        await Heart(user, HealthDataSource.Oura, 60, Hrv);
        await Heart(user, HealthDataSource.Garmin, 60, ago => Hrv(ago) + 40);

        var hrv = Signal((await Get(user))!, "Hrv");

        Assert.Equal(("Garmin", "Within", 60), (hrv.Source, hrv.State, hrv.Days));
        Assert.True(hrv.Low > 90);
        Assert.Null(hrv.Note);
    }

    [Fact]
    public async Task Switching_source_starts_the_baseline_over_with_a_note()
    {
        var user = await SeedUser();
        await Heart(user, HealthDataSource.Oura, 60, ago => ago >= 10 ? Hrv(ago) : null);
        await Heart(user, HealthDataSource.Garmin, 10, ago => Hrv(ago) + 40);

        var r = (await Get(user))!;

        Assert.Equal("Building", r.State);
        Assert.Equal(("Garmin", 10), (Signal(r, "Hrv").Source, Signal(r, "Hrv").Days));
        Assert.Equal("HRV now comes from Garmin, so its baseline started over.", Signal(r, "Hrv").Note);
    }

    [Fact]
    public async Task One_stray_reading_from_a_preferred_source_doesnt_take_over()
    {
        var user = await SeedUser();
        await Heart(user, HealthDataSource.Oura, 60, Hrv);
        await Heart(user, HealthDataSource.Manual, 1, _ => 20);

        Assert.Equal("Oura", Signal((await Get(user))!, "Hrv").Source);
    }

    [Fact]
    public async Task With_ten_days_the_baseline_is_still_being_built()
    {
        var user = await SeedUser();
        await Heart(user, HealthDataSource.Oura, 10, Hrv);

        var r = (await Get(user))!;

        Assert.Equal(("Building", "Building"), (r.State, r.Baseline));
        Assert.Contains("still being built (10 of 14 days)", Assert.Single(r.Reasons));
    }

    [Fact]
    public async Task One_bad_night_in_a_normal_week_changes_nothing()
    {
        var user = await SeedUser();
        await Heart(user, HealthDataSource.Oura, 60, ago => ago == 0 ? 30 : Hrv(ago));
        await Nights(user, 60, ago => ago == 0 ? 180 : 450 + ago % 7 * 5);

        Assert.Equal("Normal", (await Get(user))!.State);
    }

    [Fact]
    public async Task Without_data_it_says_so()
    {
        var r = (await Get(await SeedUser()))!;

        Assert.Equal(("NoData", 3), (r.State, r.Signals.Count));
    }

    public static TheoryData<PreferenceChanges> Off() =>
        new(new PreferenceChanges { TrainingScienceModule = false }, new PreferenceChanges { HealthDataModule = false }, new PreferenceChanges { ReadinessCard = false });

    [Theory]
    [MemberData(nameof(Off))]
    public async Task Switched_off_there_is_no_readiness_and_it_comes_back(PreferenceChanges off)
    {
        var user = await SeedUser(off);
        await Heart(user, HealthDataSource.Oura, 60, Hrv);
        Assert.Null(await Get(user));

        user.UpdatePreferences(new PreferenceChanges { TrainingScienceModule = true, HealthDataModule = true, ReadinessCard = true });
        Assert.Equal("Normal", (await Get(user))!.State);
    }
}

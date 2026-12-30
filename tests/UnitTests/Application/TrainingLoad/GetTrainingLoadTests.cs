using Bloom.Application.Contracts;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.TrainingLoad;

public sealed class GetTrainingLoadTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));

    private static TrainingSessionData Session(int ago, int? rpe, int sets = 0, double cardio = 0, int untimed = 0, Guid? id = null) =>
        new(id ?? Guid.NewGuid(), Today.AddDays(-ago).ToDateTime(new TimeOnly(18, 0), DateTimeKind.Utc), rpe, sets, cardio, untimed);

    private async Task<TrainingLoadData?> Get(params TrainingSessionData[] sessions) => await Get(new FakeTrainingSessionsQuery(sessions));

    private async Task<TrainingLoadData?> Get(FakeTrainingSessionsQuery query, int days = 84)
    {
        await UserRepository.Save(_user);
        return (await new GetTrainingLoad(UnitOfWork, StubCurrentUser.With(_user.Id), query, new TrainingLoadOptions())
            .Execute(new GetTrainingLoadInput(Today.AddDays(1 - days), Today))).Load;
    }

    private async Task Route(Guid workout, double minutes, double? avgHr, ZoneTimes? zones = null)
    {
        var route = ActivityRoute.CreateProcessed(_user.Id, EntityId.New<LoggedWorkoutId>(workout), "Run", Today.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), "hash", DateTime.UtcNow,
            RouteStats.Create(5000, minutes * 60 + 120, minutes * 60, null, null, avgHr, null, null, null), "poly",
            RouteStreams.Create([0, 5000], null, [50, 50.05], [4, 4], null, null, null, null, null));
        route.SetZoneTimes(zones);
        await ActivityRouteRepository.Save(route);
    }

    [Fact]
    public async Task A_session_just_after_local_midnight_counts_on_the_persons_own_day()
    {
        _user.SetTimeZone("Europe/Brussels");
        // 23:30 UTC the day before is 00:30 on Today in Brussels (winter time).
        var late = new TrainingSessionData(Guid.NewGuid(), Today.AddDays(-1).ToDateTime(new TimeOnly(23, 30), DateTimeKind.Utc), 6, 0, 50, 0);

        var load = (await Get(late))!;

        Assert.Equal(50 * 6, load.Days[^1].Load);
        Assert.Equal(0, load.Days[^2].Load ?? 0);
    }

    [Fact]
    public async Task A_recorded_length_replaces_the_estimate_from_the_sets()
    {
        var timed = Session(0, 6, sets: 10, cardio: 10, untimed: 1) with { Length = TimeSpan.FromMinutes(55) };

        var load = (await Get(timed, Session(1, 6, sets: 10)))!;

        Assert.Equal(55 * 6, load.Days[^1].Load);
        Assert.Equal(30 * 6, load.Days[^2].Load);
        Assert.Equal(new LoadCoverage(2, 0, 0, 1), load.Coverage);
    }

    [Fact]
    public async Task Without_a_time_zone_the_same_session_counts_on_its_utc_day()
    {
        var late = new TrainingSessionData(Guid.NewGuid(), Today.AddDays(-1).ToDateTime(new TimeOnly(23, 30), DateTimeKind.Utc), 6, 0, 50, 0);

        var load = (await Get(late))!;

        Assert.Equal(50 * 6, load.Days[^2].Load);
        Assert.Equal(0, load.Days[^1].Load ?? 0);
    }

    private static TrainingSessionData[] EveryOtherDay(int days) => [.. Enumerable.Range(0, days).Where(d => d % 2 == 0).Select(d => Session(d, 6, cardio: 50))];

    [Fact]
    public async Task Twelve_weeks_give_a_load_and_three_lines_for_every_day()
    {
        var load = (await Get(EveryOtherDay(84)))!;

        Assert.Equal(84, load.Days.Count);
        Assert.Equal((Today, 300.0), (load.Days[^1].Date, load.Days[^1].Load!.Value));
        Assert.Equal(0, load.Days[^2].Load);
        var last = load.Days[^1];
        Assert.InRange(last.Fitness!.Value, 145, 157);
        Assert.Equal(last.Fitness.Value - last.Fatigue!.Value, last.Form!.Value, 0.11);
        Assert.False(load.Building);
        Assert.Equal(last.Fitness.Value - load.Days[^8].Fitness!.Value, load.Ramp!.Value, 0.11);
        Assert.Equal(new LoadCoverage(42, 0, 0, 0), load.Coverage);
    }

    [Fact]
    public async Task Averages_run_over_the_whole_history_not_just_the_period()
    {
        var all = (await Get(EveryOtherDay(200)))!;
        var twoWeeks = (await Get(new FakeTrainingSessionsQuery(EveryOtherDay(200)), 14))!;

        Assert.Equal(all.Days[^1].Fitness, twoWeeks.Days[^1].Fitness);
        Assert.Equal((7, all.Ramp), (twoWeeks.Coverage.Sessions, twoWeeks.Ramp));
    }

    [Theory]
    [InlineData(27, true)]
    [InlineData(28, false)]
    public async Task Under_four_weeks_fitness_is_building_without_form(int days, bool building)
    {
        var load = (await Get([.. Enumerable.Range(0, days).Select(d => Session(d, 5, cardio: 40))]))!;

        Assert.Equal((building, days), (load.Building, load.DataDays));
        Assert.Equal(building, load.Days[^1].Form is null);
        Assert.Equal(building, load.Ramp is null);
        Assert.NotNull(load.Days[^1].Fitness);
        Assert.Null(load.Days[^2].Form);
    }

    [Fact]
    public async Task Sessions_without_an_rpe_are_counted_as_missing_and_not_as_rest()
    {
        var rated = (await Get(Session(30, 6, cardio: 60), Session(0, null, cardio: 60)))!;
        var rest = (await Get(Session(30, 6, cardio: 60)))!;

        Assert.Equal(new LoadCoverage(2, 1, 0, 0), rated.Coverage);
        Assert.Equal((null, 1), (rated.Days[^1].Load, rated.Days[^1].Missing));
        Assert.Equal(rated.Days[^2].Fitness, rated.Days[^1].Fitness);
        Assert.Equal((0, 0), (rest.Days[^1].Load, rest.Days[^1].Missing));
        Assert.True(rest.Days[^1].Fatigue < rated.Days[^1].Fatigue);
    }

    [Fact]
    public async Task A_session_rated_zero_is_a_load_of_zero()
    {
        var load = (await Get(Session(0, 0, cardio: 60)))!;

        Assert.Equal((0, 0), (load.Days[^1].Load, load.Coverage.NotRated));
    }

    [Fact]
    public async Task A_strength_sessions_length_is_estimated_from_its_sets()
    {
        var load = (await Get(Session(0, 7, sets: 20)))!;

        Assert.Equal(7 * 20 * 3, load.Days[^1].Load);
        Assert.Equal(new LoadCoverage(1, 0, 0, 1), load.Coverage);
    }

    [Fact]
    public async Task Cardio_without_a_time_uses_the_recorded_activity_else_it_has_no_length()
    {
        var id = Guid.NewGuid();
        await Route(id, 45, null);

        var load = (await Get(Session(0, 4, untimed: 1, id: id), Session(1, 4, untimed: 1)))!;

        Assert.Equal((180, null), (load.Days[^1].Load, load.Days[^2].Load));
        Assert.Equal(new LoadCoverage(2, 0, 1, 0), load.Coverage);
    }

    [Fact]
    public async Task Cardio_with_a_heart_rate_has_banisters_trimp()
    {
        var id = Guid.NewGuid();
        await Route(id, 45, 150);
        _user.SetSex(Sex.Male);
        _user.SetHeartRateZones(HeartRateZones.Create(HeartRateZoneMethod.HeartRateReserve, 190, 50, null));

        var load = (await Get(Session(0, 5, cardio: 45, id: id)))!;

        Assert.Equal(("Banister", 81.1, 1), (load.TrimpMethod, load.Days[^1].Trimp!.Value, load.HeartRateSessions));
        Assert.Equal(225, load.Days[^1].Load);
    }

    [Fact]
    public async Task The_resting_heart_rate_can_come_from_a_device()
    {
        var id = Guid.NewGuid();
        await Route(id, 45, 150);
        await HeartMetricsRepository.Save(HeartMetrics.Create(_user.Id, Today, HealthDataSource.Garmin, "h", 50));
        _user.SetSex(Sex.Male);
        _user.SetHeartRateZones(HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null));

        Assert.Equal(81.1, (await Get(Session(0, 5, cardio: 45, id: id)))!.Days[^1].Trimp);
    }

    [Fact]
    public async Task Without_a_resting_heart_rate_it_is_edwards_zones()
    {
        var id = Guid.NewGuid();
        var zones = HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null);
        await Route(id, 45, 150, ZoneTimes.Create(zones.Fingerprint, [0, 600, 1800, 300, 0]));
        _user.SetSex(Sex.Male);
        _user.SetHeartRateZones(zones);

        var load = (await Get(Session(0, 5, cardio: 45, id: id)))!;

        Assert.Equal(("Edwards", 10 * 2 + 30 * 3 + 5 * 4), (load.TrimpMethod, load.Days[^1].Trimp!.Value));
    }

    [Fact]
    public async Task Without_saved_zones_trimp_uses_automatic_ones_and_with_cardio_off_there_is_none()
    {
        var id = Guid.NewGuid();
        await Route(id, 45, 150);
        var noneSaved = (await Get(Session(0, 5, cardio: 45, id: id)))!;
        Assert.Equal(("Edwards", 1), (noneSaved.TrimpMethod, noneSaved.HeartRateSessions));

        _user.SetHeartRateZones(HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null));
        _user.UpdatePreferences(new PreferenceChanges { CardioModule = false });
        var off = (await Get(Session(0, 5, cardio: 45, id: id)))!;
        Assert.Equal((null, 0, 225), (off.TrimpMethod, off.HeartRateSessions, off.Days[^1].Load));
    }

    [Fact]
    public async Task Switched_off_nothing_is_calculated_and_it_comes_back()
    {
        _user.UpdatePreferences(new PreferenceChanges { TrainingScienceModule = false });
        var query = new FakeTrainingSessionsQuery(Session(0, 5, cardio: 45));
        Assert.Null(await Get(query));
        Assert.Equal(0, query.Calls);

        _user.UpdatePreferences(new PreferenceChanges { TrainingScienceModule = true });
        Assert.Equal(225, (await Get(query))!.Days[^1].Load);
    }

    [Fact]
    public async Task Nothing_logged_is_an_empty_building_chart()
    {
        var load = (await Get())!;

        Assert.Equal((true, 0, 84), (load.Building, load.DataDays, load.Days.Count));
        Assert.All(load.Days, d => Assert.Null(d.Fitness));
    }

    [Fact]
    public async Task A_backwards_or_endless_range_is_refused()
    {
        await Assert.ThrowsAsync<BloomGeneralException>(() => Get(new FakeTrainingSessionsQuery(), -1));
        await Assert.ThrowsAsync<BloomGeneralException>(() => Get(new FakeTrainingSessionsQuery(), GetTrainingLoad.MaxDays + 2));
    }

    [Fact]
    public async Task The_same_training_every_day_is_that_fitness_from_the_first_day_with_a_form_of_zero()
    {
        var load = (await Get([.. Enumerable.Range(0, 35).Select(d => Session(d, 5, cardio: 40))]))!;

        Assert.All(load.Days.TakeLast(35), d => Assert.Equal((200.0, 200.0), (d.Fitness!.Value, d.Fatigue!.Value)));
        Assert.Equal((0.0, 0.0), (load.Days[^1].Form!.Value, load.Ramp!.Value));
    }

    // ── Everyday activity (#392) ──

    private static TrainingSessionData Everyday(int ago, int? hr, double cardio = 15, int? rpe = null, Guid? id = null) =>
        Session(ago, rpe, cardio: cardio, id: id) with { Kind = WorkoutKind.Everyday, AvgHeartRate = hr };

    private void KnownHeart() => _user.SetHeartRateZones(HeartRateZones.Create(HeartRateZoneMethod.HeartRateReserve, 190, 50, null, null));

    [Fact]
    public async Task An_everyday_ride_adds_a_load_estimated_from_its_heart_rate()
    {
        KnownHeart();
        // 120 bpm is half of the reserve between 50 and 190: moderate, a 3.
        var load = (await Get(Session(0, 6, cardio: 50), Everyday(0, 120), Everyday(1, 120)))!;

        Assert.Equal((300 + 45, 45), (load.Days[^1].Load, load.Days[^1].EstimatedLoad));
        Assert.Equal((45, 45), (load.Days[^2].Load, load.Days[^2].EstimatedLoad));
        Assert.Equal(0, load.Days[^3].EstimatedLoad);
        Assert.Equal(new LoadCoverage(1, 0, 0, 0, 2), load.Coverage);
    }

    [Fact]
    public async Task An_own_rating_wins_over_the_estimate()
    {
        KnownHeart();
        var load = (await Get(Everyday(0, 120, rpe: 7)))!;

        Assert.Equal((105, 0), (load.Days[^1].Load, load.Days[^1].EstimatedLoad));
        Assert.Equal(new LoadCoverage(0, 0, 0, 0), load.Coverage);
    }

    [Fact]
    public async Task The_routes_heart_rate_goes_before_the_recordings()
    {
        KnownHeart();
        var id = Guid.NewGuid();
        await Route(id, 20, 162); // 80% of the reserve: vigorous, a 5
        var load = (await Get(Everyday(0, 90, id: id)))!;

        Assert.Equal(15 * 5, load.Days[^1].Load);
    }

    [Fact]
    public async Task Without_a_length_the_recordings_own_is_used()
    {
        KnownHeart();
        var load = (await Get(Everyday(0, 120, cardio: 0) with { UntimedCardioSets = 1, RecordedSeconds = 600 }))!;

        Assert.Equal(30, load.Days[^1].Load);
    }

    [Theory]
    [InlineData(false, 120)] // no max or resting heart rate
    [InlineData(true, null)] // no recording
    public async Task Everyday_activity_without_a_load_leaves_the_day_as_if_it_were_not_there(bool heart, int? hr)
    {
        if (heart) KnownHeart();
        TrainingSessionData[] training = [Session(5, 6, cardio: 50), Session(2, null, cardio: 50)];
        var without = (await Get(training))!;
        var with = (await Get([.. training, Everyday(40, hr), Everyday(2, hr), Everyday(1, hr)]))!;

        Assert.Equal(without.Days, with.Days);
        Assert.Equal((without.Coverage, without.DataDays, without.Building), (with.Coverage, with.DataDays, with.Building));
    }

    [Fact]
    public async Task A_day_whose_workout_has_no_load_stays_missing()
    {
        KnownHeart();
        var load = (await Get(Session(0, null, cardio: 50), Everyday(0, 120)))!;

        Assert.Equal((null, 1, 0), (load.Days[^1].Load, load.Days[^1].Missing, load.Days[^1].EstimatedLoad));
        Assert.Equal(new LoadCoverage(1, 1, 0, 0), load.Coverage);
    }
}

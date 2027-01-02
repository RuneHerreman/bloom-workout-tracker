using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Programs;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.TrainingPrograms.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Domain.WorkoutTemplates.ValueObjects;
using Bloom.Shared.Exceptions;

namespace UnitTests.Application.ActivitySources;

/// <summary>Planned rides on the calendar of a connected app (#354).</summary>
public sealed class PlannedWorkoutPublishingTests : ActivitySourceTestBase
{
    private sealed class FakePublisher : IPlannedWorkoutPublisher
    {
        private int _made;
        public Dictionary<string, PlannedWorkout> Calendar { get; } = [];
        public int Requests { get; private set; }
        public Exception? Fails { get; set; }
        /// <summary>Lets this many requests through before <see cref="Fails"/>.</summary>
        public int FailsAfter { get; set; }

        public string Source => "test";
        public IReadOnlySet<CardioDiscipline> Disciplines { get; } = new HashSet<CardioDiscipline> { CardioDiscipline.Ride };

        public Task<string> Publish(string accessToken, PlannedWorkout workout, string? id, CancellationToken ct = default)
        {
            Request();
            id ??= $"e{++_made}";
            Calendar[id] = workout;
            return Task.FromResult(id);
        }

        public Task Remove(string accessToken, string id, CancellationToken ct = default)
        {
            Request();
            Calendar.Remove(id);
            return Task.CompletedTask;
        }

        private void Request()
        {
            Requests++;
            if (Fails is not null && Requests > FailsAfter) throw Fails;
        }
    }

    // A Monday.
    private static readonly DateOnly Monday = new(2027, 1, 4);
    private static readonly DateOnly Tuesday = Monday.AddDays(1);
    private static readonly DateTime Now = new(2027, 1, 4, 8, 0, 0, DateTimeKind.Utc);

    private readonly FakePublisher _publisher = new();

    private async Task<Exercise> Ride(CardioDiscipline discipline = CardioDiscipline.Ride)
    {
        var exercise = Exercise.Create($"Test {discipline}", "Cardio.", ExerciseType.Cardio, ["Legs"], discipline: discipline);
        await ExerciseRepository.Save(exercise);
        return exercise;
    }

    private static List<PlannedSet> Intervals() =>
    [
        PlannedSet.CreateCardio(1, TimeSpan.FromMinutes(10), 4, PlannedDistanceUnit.Km, SetMarker.WarmUp, CardioTarget.Create(CardioTargetKind.HeartRateZone, 1)),
        PlannedSet.CreateCardio(2, TimeSpan.FromMinutes(8), 4, PlannedDistanceUnit.Km, null, CardioTarget.Create(CardioTargetKind.Pace, 120)),
        PlannedSet.CreateCardio(3, TimeSpan.FromMinutes(4), 1.5m, PlannedDistanceUnit.Km, SetMarker.Recovery),
    ];

    private async Task<WorkoutTemplate> Template(Exercise exercise, List<PlannedSet>? sets = null)
    {
        var template = WorkoutTemplate.Create(User.Id, "Tempo ride", [TemplateExercise.Create(exercise.Id, 1, sets ?? Intervals())]);
        await WorkoutTemplateRepository.Save(template);
        return template;
    }

    /// <summary>A one-week program with the template on Tuesday, running from this Monday.</summary>
    private async Task<TrainingProgram> Program(WorkoutTemplate template, ProgramWeek? week = null)
    {
        var program = TrainingProgram.Create(User.Id, "Plan", [ProgramDay.Create(DayOfWeek.Tuesday, template.Id.Value)], [week ?? ProgramWeek.Create()]);
        program.Start(Monday, repeats: false);
        await ProgramRepository.Save(program);
        return program;
    }

    private async Task<(ActivitySourceConnection Connection, TrainingProgram Program, WorkoutTemplate Template)> Planned()
    {
        var template = await Template(await Ride());
        return (await Connect(), await Program(template), template);
    }

    private PlannedWorkoutPublishing Publishing() => new(UnitOfWork, Sources, Importer(), CreateLogger<PlannedWorkoutPublishing>());

    private Task Publish(ActivitySourceConnection connection, DateTime? now = null, bool asked = false) =>
        Publishing().Run(connection.Id, _publisher, now ?? Now, asked, CancellationToken.None);

    [Fact]
    public async Task A_planned_ride_is_put_on_its_day_with_its_steps_and_targets()
    {
        User.SetHeartRateZones(HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null));
        var (connection, _, _) = await Planned();

        await Publish(connection);

        var ride = Assert.Single(_publisher.Calendar.Values);
        Assert.Equal(Tuesday, ride.Date);
        Assert.Equal("Tempo ride", ride.Name);
        Assert.Equal(
        [
            new PlannedWorkoutStep(SetMarker.WarmUp, TimeSpan.FromMinutes(10), 4, HeartRate: new PlannedHeartRate(1, 50, 60)),
            new PlannedWorkoutStep(null, TimeSpan.FromMinutes(8), 4, PaceSeconds: 120),
            new PlannedWorkoutStep(SetMarker.Recovery, TimeSpan.FromMinutes(4), 1.5m),
        ], ride.Steps);
    }

    [Fact]
    public async Task Nothing_changed_means_no_request()
    {
        var (connection, _, _) = await Planned();
        await Publish(connection);

        await Publish(connection, Now.AddMinutes(5));

        Assert.Equal(1, _publisher.Requests);
    }

    [Fact]
    public async Task A_changed_session_updates_the_same_one()
    {
        var (connection, _, template) = await Planned();
        await Publish(connection);

        template.Update("Long ride", [TemplateExercise.Create(template.TemplateExercises[0].ExerciseId, 1, [PlannedSet.CreateCardio(1, TimeSpan.FromHours(2), 50, PlannedDistanceUnit.Km)])]);
        await Publish(connection);

        var (id, ride) = Assert.Single(_publisher.Calendar);
        Assert.Equal("e1", id);
        Assert.Equal("Long ride", ride.Name);
        Assert.Equal(TimeSpan.FromHours(2), Assert.Single(ride.Steps).Duration);
    }

    [Fact]
    public async Task A_moved_session_moves_along()
    {
        var (connection, program, _) = await Planned();
        await Publish(connection);

        program.Move(Tuesday, Tuesday.AddDays(2));
        await Publish(connection);

        var (id, ride) = Assert.Single(_publisher.Calendar);
        Assert.Equal(("e1", Tuesday.AddDays(2)), (id, ride.Date));
    }

    [Fact]
    public async Task A_missed_session_moved_to_later_that_week_moves_along_too()
    {
        var (connection, program, _) = await Planned();
        await Publish(connection);

        program.Move(Tuesday, Tuesday.AddDays(3));
        await Publish(connection, Now.AddDays(2));

        Assert.Equal(Tuesday.AddDays(3), Assert.Single(_publisher.Calendar.Values).Date);
    }

    [Theory]
    [InlineData("skip")]
    [InlineData("stop")]
    [InlineData("delete program")]
    [InlineData("delete template")]
    public async Task A_session_that_is_gone_is_taken_off(string how)
    {
        var (connection, program, template) = await Planned();
        await Publish(connection);

        switch (how)
        {
            case "skip": program.Move(Tuesday, null); break;
            case "stop": program.Stop(); break;
            case "delete program": await ProgramRepository.Remove(program); break;
            default: await WorkoutTemplateRepository.Remove(template); break;
        }
        await Publish(connection);

        Assert.Empty(_publisher.Calendar);
        Assert.Empty(PublishedWorkoutRepository.All);
    }

    [Fact]
    public async Task A_day_that_has_passed_stays_on_the_calendar()
    {
        var (connection, program, _) = await Planned();
        await Publish(connection);

        program.Stop();
        await Publish(connection, Now.AddDays(3));
        await Publish(connection, Now.AddDays(30));

        Assert.Single(_publisher.Calendar);
        // By then there's nothing left to follow.
        Assert.Empty(PublishedWorkoutRepository.All);
    }

    [Fact]
    public async Task The_weeks_distance_counts()
    {
        var template = await Template(await Ride(), [PlannedSet.CreateCardio(1, TimeSpan.FromHours(1), 30, PlannedDistanceUnit.Km)]);
        await Program(template, ProgramWeek.Create(distances: [ProgramDistance.Create(DayOfWeek.Tuesday, 45)]));

        await Publish(await Connect());

        Assert.Equal(TimeSpan.FromMinutes(90), Assert.Single(Assert.Single(_publisher.Calendar.Values).Steps).Duration);
    }

    [Theory]
    [InlineData(CardioDiscipline.Run)]
    [InlineData(CardioDiscipline.Swim)]
    public async Task Only_rides_are_sent(CardioDiscipline discipline)
    {
        await Program(await Template(await Ride(discipline)));

        await Publish(await Connect());

        Assert.Equal(0, _publisher.Requests);
    }

    [Fact]
    public async Task Cardio_or_programs_off_sends_nothing()
    {
        var (connection, _, _) = await Planned();
        User.UpdatePreferences(new PreferenceChanges { ProgramsModule = false });
        await Publish(connection);
        User.UpdatePreferences(new PreferenceChanges { ProgramsModule = true, CardioModule = false });
        await Publish(connection);

        Assert.Equal(0, _publisher.Requests);
    }

    [Fact]
    public async Task A_refusal_is_kept_and_stops_it_until_connected_again()
    {
        var (connection, _, _) = await Planned();
        _publisher.Fails = new ActivitySourceAccessRevokedException("no");

        await Publish(connection);
        await Publish(connection, Now.AddDays(1));

        Assert.Equal(1, _publisher.Requests);
        Assert.Equal(PublishProblem.AccessRefused, connection.PublishProblem);

        _publisher.Fails = null;
        connection.Reconnect(AccountId, "Athlete", "new", "", Now.AddYears(1));
        Assert.Null(connection.PublishProblem);
        await Publish(connection);
        Assert.Single(_publisher.Calendar);
    }

    [Fact]
    public async Task A_failure_rests_an_hour_unless_asked()
    {
        var (connection, _, _) = await Planned();
        _publisher.Fails = new HttpRequestException("down");

        await Publish(connection);
        await Publish(connection, Now.AddMinutes(5));
        Assert.Equal(1, _publisher.Requests);
        Assert.Equal(PublishProblem.Failed, connection.PublishProblem);

        await Publish(connection, Now.AddMinutes(5), asked: true);
        Assert.Equal(2, _publisher.Requests);

        _publisher.Fails = null;
        await Publish(connection, Now.AddMinutes(70));
        Assert.Null(connection.PublishProblem);
        Assert.Single(_publisher.Calendar);
    }

    [Fact]
    public async Task What_was_sent_before_a_failure_isnt_sent_again()
    {
        var template = await Template(await Ride());
        var program = TrainingProgram.Create(User.Id, "Plan",
            [ProgramDay.Create(DayOfWeek.Tuesday, template.Id.Value), ProgramDay.Create(DayOfWeek.Friday, template.Id.Value)], [ProgramWeek.Create()]);
        program.Start(Monday, repeats: false);
        await ProgramRepository.Save(program);
        var connection = await Connect();
        (_publisher.Fails, _publisher.FailsAfter) = (new HttpRequestException("down"), 1);
        await Publish(connection);

        _publisher.Fails = null;
        await Publish(connection, Now.AddHours(2));

        Assert.Equal(3, _publisher.Requests);
        Assert.Equal(2, _publisher.Calendar.Count);
    }

    [Fact]
    public async Task Another_account_gets_its_own_and_the_old_one_is_left_alone()
    {
        var (connection, _, _) = await Planned();
        await Publish(connection);

        connection.Reconnect("43", "Someone else", "new", "", Now.AddYears(1));
        await Publish(connection);

        Assert.Equal(["e1", "e2"], _publisher.Calendar.Keys);
        Assert.Equal("43", Assert.Single(PublishedWorkoutRepository.All).ExternalAccountId);
    }

    [Fact]
    public async Task Disconnected_sends_nothing()
    {
        var (connection, _, _) = await Planned();
        await ActivitySourceConnectionRepository.Remove(connection);

        await new AutoPublishPlannedWorkouts(UnitOfWork, [_publisher], Publishing(), CreateLogger<AutoPublishPlannedWorkouts>()).Run(CancellationToken.None);

        Assert.Equal(0, _publisher.Requests);
    }

    [Theory]
    [InlineData(1, 50, 60)]
    [InlineData(3, 70, 80)]
    [InlineData(5, 90, 100)]
    public void A_zone_is_sent_by_its_own_edges(int zone, int low, int high) =>
        Assert.Equal(new PlannedHeartRate(zone, low, high), PlannedWorkoutCalendar.HeartRate(zone, HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null)));

    [Fact]
    public void Without_a_max_heart_rate_only_the_zone_is_sent() =>
        Assert.Equal(new PlannedHeartRate(3), PlannedWorkoutCalendar.HeartRate(3, HeartRateZones.Create(HeartRateZoneMethod.Lthr, null, null, 170)));

    [Fact]
    public void Race_day_and_the_days_before_the_start_have_no_workout()
    {
        var template = Guid.NewGuid();
        var program = TrainingProgram.Create(User.Id, "Plan",
            [ProgramDay.Create(DayOfWeek.Monday, template), ProgramDay.Create(DayOfWeek.Wednesday, template), ProgramDay.Create(DayOfWeek.Sunday, template)], [ProgramWeek.Create(), ProgramWeek.Create()]);
        program.Start(Tuesday, false, Guid.NewGuid(), Monday.AddDays(13));

        var slots = PlannedWorkoutCalendar.Slots(program.ToData(), Monday, Monday.AddDays(20));

        Assert.Equal([Monday.AddDays(2), Monday.AddDays(6), Monday.AddDays(7), Monday.AddDays(9)], slots.Select(s => s.Date));
    }
}

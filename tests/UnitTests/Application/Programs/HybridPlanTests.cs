using Bloom.Application.CardioFueling;
using Bloom.Application.Nutrition;
using Bloom.Application.Programs;
using Bloom.Domain.CardioFueling;
using Bloom.Domain.CardioFueling.ValueObjects;
using Bloom.Domain.Exercises;
using Bloom.Domain.Goals;
using Bloom.Domain.Goals.ValueObjects;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Shared;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.TrainingPrograms.ValueObjects;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Programs;

/// <summary>Plans with a race (#352) and the carb-loading days around it (#353).</summary>
public sealed class HybridPlanTests : ApplicationTestBase
{
    private static readonly DateOnly Start = new(2026, 12, 7);
    private static readonly DateOnly RaceDay = Start.AddDays(7 * 12 + 6);

    private async Task<(User User, Race Race)> Seed(int raceMinutes = 120)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 70m, 180, 3, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        var race = Race.Create(Guid.NewGuid(), "Half", RaceDay, new TimeOnly(9, 0), FuelSport.Running, 21.1m, raceMinutes, null, null);
        var fuel = CardioFuel.Create(user.Id);
        fuel.SaveRace(race);
        await CardioFuelRepository.Save(fuel);
        return (user, race);
    }

    private async Task<TrainingProgram> Plan(User user)
    {
        var program = TrainingProgram.Create(user.Id, "Half", [ProgramDay.Create(DayOfWeek.Tuesday, Guid.NewGuid())], [ProgramWeek.Create(cardioKm: 30)]);
        await ProgramRepository.Save(program);
        return program;
    }

    [Fact]
    public async Task Starting_with_a_race_ends_the_plan_on_race_day()
    {
        var (user, race) = await Seed();
        var program = await Plan(user);

        var output = await new SetProgramStart(UnitOfWork, StubCurrentUser.With(user.Id))
            .Execute(new SetProgramStartInput(program.Id.Value, Start, false, race.Id));

        Assert.Equal(RaceDay, output.Program.EndDate);
        Assert.Equal(race.Id, output.Program.RaceId);
    }

    [Fact]
    public async Task A_race_that_is_not_saved_is_refused()
    {
        var (user, _) = await Seed();
        var program = await Plan(user);

        await Assert.ThrowsAnyAsync<Exception>(() => new SetProgramStart(UnitOfWork, StubCurrentUser.With(user.Id))
            .Execute(new SetProgramStartInput(program.Id.Value, Start, false, Guid.NewGuid())));
    }

    private async Task<(TrainingProgram Program, Goal Goal)> Aimed(User user, Race race)
    {
        var program = await Plan(user);
        program.Start(Start, false, race.Id, race.Date);
        var goal = Goal.Create(user.Id, GoalTarget.Create(GoalKind.CardioTime, 7200, EntityId.New<ExerciseId>(), distanceKm: race.DistanceKm), Start, null, race.Date);
        await GoalRepository.Save(goal);
        return (program, goal);
    }

    private Task Move(User user, Race race, DateOnly date) => new SaveRace(UnitOfWork, StubCurrentUser.With(user.Id)).Execute(
        new SaveRaceInput(race.Id, race.Name, date, race.StartTime, race.Sport.ToString(), race.DistanceKm, race.Minutes, null, null));

    [Theory]
    [InlineData(14)]
    [InlineData(-14)]
    public async Task Moving_the_race_moves_the_end_of_the_plan_and_its_goal(int days)
    {
        var (user, race) = await Seed();
        var (program, goal) = await Aimed(user, race);

        await Move(user, race, RaceDay.AddDays(days));

        Assert.Equal(RaceDay.AddDays(days), program.EndDate);
        Assert.Equal(race.Id, program.RaceId);
        Assert.Equal(RaceDay.AddDays(days), goal.Deadline);
    }

    [Fact]
    public async Task A_race_moved_to_before_the_plan_leaves_the_plan_on_its_own()
    {
        var (user, race) = await Seed();
        var (program, goal) = await Aimed(user, race);

        await Move(user, race, Start.AddDays(-1));

        Assert.Null(program.RaceId);
        Assert.Null(program.EndDate);
        Assert.Equal(Start, program.StartDate);
        Assert.Equal(RaceDay, goal.Deadline);
    }

    [Fact]
    public async Task Deleting_the_race_lets_the_plan_run_its_weeks()
    {
        var (user, race) = await Seed();
        var (program, goal) = await Aimed(user, race);

        await new DeleteRace(UnitOfWork, StubCurrentUser.With(user.Id)).Execute(new DeleteRaceInput(race.Id));

        Assert.Null(program.RaceId);
        Assert.Null(program.EndDate);
        Assert.Equal(Start, program.StartDate);
        Assert.Equal(RaceDay, goal.Deadline);
    }

    [Fact]
    public async Task Another_race_moving_changes_nothing()
    {
        var (user, race) = await Seed();
        var (program, goal) = await Aimed(user, race);
        var other = Race.Create(Guid.NewGuid(), "10K", RaceDay, new TimeOnly(9, 0), FuelSport.Running, 10m, 50, null, null);
        (await CardioFuelRepository.ForUser(user.Id)).Value.SaveRace(other);

        await Move(user, other, RaceDay.AddDays(7));

        Assert.Equal(RaceDay, program.EndDate);
        Assert.Equal(RaceDay, goal.Deadline);
    }

    [Fact]
    public async Task A_workout_is_linked_to_one_planned_day()
    {
        var (user, _) = await Seed();
        var program = await Plan(user);
        var (tuesday, workout) = (Start.AddDays(1), Guid.NewGuid());
        Task<LinkProgramWorkoutOutput> Link(DateOnly date, Guid? id) =>
            new LinkProgramWorkout(UnitOfWork, StubCurrentUser.With(user.Id)).Execute(new LinkProgramWorkoutInput(program.Id.Value, date, id));

        await Link(tuesday, workout);
        Assert.Equal([new ProgramLinkData(tuesday.AddDays(7), workout)], (await Link(tuesday.AddDays(7), workout)).Program.Links);
        Assert.Equal(new ProgramLinkData(tuesday, null), (await Link(tuesday, null)).Program.Links[0]);
        await Assert.ThrowsAsync<ArgumentException>(() => Link(Start, workout));
    }

    private async Task<NutritionTargetsData?> Targets(User user, DateOnly day)
    {
        await NutritionTargetsRepository.Save(NutritionTargets.Create(user.Id, Start.AddDays(-60), 2500, 160, 300, 70));
        return (await new GetNutritionTargets(UnitOfWork, StubCurrentUser.With(user.Id), new FakeTrainingDaysQuery([]))
            .Execute(new GetNutritionTargetsInput(day))).Targets;
    }

    [Fact]
    public async Task The_day_before_a_long_race_has_a_carb_target_and_the_race_breakfast_too()
    {
        var (user, _) = await Seed();

        Assert.Equal(560, (await Targets(user, RaceDay.AddDays(-1)))!.CarbsG);
        Assert.Equal(140, (await Targets(user, RaceDay))!.BreakfastCarbsG);
        Assert.Equal(300, (await Targets(user, RaceDay.AddDays(-3)))!.CarbsG);
    }

    [Fact]
    public async Task A_short_race_or_nutrition_off_sets_nothing()
    {
        var (user, _) = await Seed(raceMinutes: 80);
        Assert.Equal(300, (await Targets(user, RaceDay.AddDays(-1)))!.CarbsG);

        var (other, _) = await Seed();
        other.UpdatePreferences(new PreferenceChanges { NutritionModule = false });
        Assert.Equal(300, (await Targets(other, RaceDay.AddDays(-1)))!.CarbsG);
    }

    [Fact]
    public async Task Deleting_the_race_removes_the_targets()
    {
        var (user, race) = await Seed();
        (await CardioFuelRepository.ForUser(user.Id)).Value.DeleteRace(race.Id);

        Assert.Equal(300, (await Targets(user, RaceDay.AddDays(-1)))!.CarbsG);
    }
}

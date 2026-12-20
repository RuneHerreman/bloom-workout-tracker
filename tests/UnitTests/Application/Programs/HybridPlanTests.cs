using Bloom.Application.Nutrition;
using Bloom.Application.Programs;
using Bloom.Domain.CardioFueling;
using Bloom.Domain.CardioFueling.ValueObjects;
using Bloom.Domain.Nutrition;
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
        var program = TrainingProgram.Create(user.Id, "Half", [ProgramDay.Create(DayOfWeek.Tuesday, Guid.NewGuid(), Guid.NewGuid())], [ProgramWeek.Create(cardioKm: 30)]);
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

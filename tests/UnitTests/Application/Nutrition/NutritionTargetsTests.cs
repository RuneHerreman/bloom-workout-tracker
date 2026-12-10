using Bloom.Application.Nutrition;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

public sealed class NutritionTargetsTests : ApplicationTestBase
{
    private readonly UserId _user = EntityId.New<UserId>();

    private SetNutritionTargets Set() => new(UnitOfWork, StubCurrentUser.With(_user), new FakeTrainingDaysQuery(), TimeProvider.System, CreateLogger<SetNutritionTargets>());
    private GetNutritionTargets Get() => new(UnitOfWork, StubCurrentUser.With(_user), new FakeTrainingDaysQuery());

    [Fact]
    public async Task Get_BeforeAnyWereSet_ShouldBeNull() =>
        Assert.Null((await Get().Execute(new GetNutritionTargetsInput())).Targets);

    [Fact]
    public async Task Set_ThenSetAgain_ShouldKeepOneSetWithTheLatestValues()
    {
        var today = new DateOnly(2026, 12, 6);
        await Set().Execute(new SetNutritionTargetsInput(2400, 170, 260, 75, today));
        await Set().Execute(new SetNutritionTargetsInput(2200, 170, 220, 70, today));

        Assert.Equal(new NutritionTargetsData(today, 2200, 170, 220, 70), (await Get().Execute(new GetNutritionTargetsInput())).Targets);
        Assert.Single(NutritionTargetsRepository.All);
    }

    [Fact]
    public async Task Get_ForADay_ShouldGiveTheTargetsThatAppliedThen()
    {
        var today = new DateOnly(2026, 12, 6);
        await Set().Execute(new SetNutritionTargetsInput(2400, 170, 260, 75, today.AddDays(-10)));
        await Set().Execute(new SetNutritionTargetsInput(2200, 170, 220, 70, today));

        Assert.Equal(2400, (await Get().Execute(new GetNutritionTargetsInput(today.AddDays(-1)))).Targets!.Kcal);
        Assert.Equal(2200, (await Get().Execute(new GetNutritionTargetsInput(today))).Targets!.Kcal);
        Assert.Null((await Get().Execute(new GetNutritionTargetsInput(today.AddDays(-11)))).Targets);
    }

    [Fact]
    public async Task Set_OutOfRange_ShouldSayWhy() =>
        await Assert.ThrowsAsync<InvalidNutritionException>(() => Set().Execute(new SetNutritionTargetsInput(100, 0, 0, 0)));
}

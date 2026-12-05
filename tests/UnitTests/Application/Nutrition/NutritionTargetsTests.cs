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

    private SetNutritionTargets Set() => new(UnitOfWork, StubCurrentUser.With(_user), CreateLogger<SetNutritionTargets>());
    private GetNutritionTargets Get() => new(UnitOfWork, StubCurrentUser.With(_user));

    [Fact]
    public async Task Get_BeforeAnyWereSet_ShouldBeNull() =>
        Assert.Null((await Get().Execute(new GetNutritionTargetsInput())).Targets);

    [Fact]
    public async Task Set_ThenSetAgain_ShouldKeepOneSetWithTheLatestValues()
    {
        await Set().Execute(new SetNutritionTargetsInput(2400, 170, 260, 75));
        await Set().Execute(new SetNutritionTargetsInput(2200, 170, 220, 70));

        Assert.Equal(new NutritionTargetsData(2200, 170, 220, 70), (await Get().Execute(new GetNutritionTargetsInput())).Targets);
        Assert.Single(NutritionTargetsRepository.All);
    }

    [Fact]
    public async Task Set_OutOfRange_ShouldSayWhy() =>
        await Assert.ThrowsAsync<InvalidNutritionException>(() => Set().Execute(new SetNutritionTargetsInput(100, 0, 0, 0)));
}

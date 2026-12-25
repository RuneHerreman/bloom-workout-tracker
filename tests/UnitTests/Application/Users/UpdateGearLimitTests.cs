using Bloom.Application.Users;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Users;

public sealed class UpdateGearLimitTests : ApplicationTestBase
{
    private async Task<User> SeedUser(params string[] gear)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        user.UpdateGear([.. gear]);
        await UserRepository.Save(user);
        return user;
    }

    private UpdateGearLimit CreateUseCase(UserId userId) => new(UnitOfWork, StubCurrentUser.With(userId), CreateLogger<UpdateGearLimit>());

    [Theory]
    [InlineData(650)]
    [InlineData(0)]
    public async Task Execute_WithKilometres_ShouldSetLimit(int km)
    {
        var user = await SeedUser("Pegasus");

        await CreateUseCase(user.Id).Execute(new UpdateGearLimitInput("Pegasus", km));

        Assert.Equal(km, (await UserRepository.ById(user.Id)).Value.GearLimits["Pegasus"]);
    }

    [Fact]
    public async Task Execute_WithNull_ShouldGoBackToTheUsual()
    {
        var user = await SeedUser("Pegasus");
        user.SetGearLimit("Pegasus", 650);

        await CreateUseCase(user.Id).Execute(new UpdateGearLimitInput("Pegasus", null));

        Assert.Empty((await UserRepository.ById(user.Id)).Value.GearLimits);
    }

    [Theory]
    [InlineData("Pegasus", -1)]
    [InlineData("Pegasus", User.MaxGearLimitKm + 1)]
    [InlineData("Something else", 650)]
    public async Task Execute_OutOfRangeOrUnknownItem_ShouldThrow(string name, int km)
    {
        var user = await SeedUser("Pegasus");

        await Assert.ThrowsAsync<BloomGeneralException>(() => CreateUseCase(user.Id).Execute(new UpdateGearLimitInput(name, km)));
    }

    [Fact]
    public async Task Limit_FollowsARename_AndGoesWithTheItem()
    {
        var user = await SeedUser("Shoes", "Bike");
        user.SetGearLimit("Shoes", 650);

        user.RenameGear("Shoes", "Pegasus 41");
        Assert.Equal(new Dictionary<string, int> { ["Pegasus 41"] = 650 }, user.GearLimits);

        user.UpdateGear(["Bike"]);
        Assert.Empty(user.GearLimits);
    }
}

using Bloom.Application.Users;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Users;

public sealed class UserPreferencesUseCaseTests : ApplicationTestBase
{
    private async Task<User> SeedUser()
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        return user;
    }

    private UpdateUserPreferences BuildUpdate(StubCurrentUser currentUser) =>
        new(UnitOfWork, currentUser, CreateLogger<UpdateUserPreferences>());

    [Fact]
    public async Task Get_returns_the_defaults_for_a_new_account()
    {
        var user = await SeedUser();

        var output = await new GetUserPreferences(UnitOfWork, StubCurrentUser.With(user.Id)).Execute(new GetUserPreferencesInput());

        Assert.Equal(UserPreferences.Default, output.Preferences);
        Assert.True(output.ShowOnLeaderboard);
    }

    [Fact]
    public async Task Update_changes_only_the_given_settings_and_is_saved()
    {
        var user = await SeedUser();

        var output = await BuildUpdate(StubCurrentUser.With(user.Id)).Execute(new UpdateUserPreferencesInput(
            new PreferenceChanges { NutritionModule = false, HideSensitiveNumbers = true }, ShowOnLeaderboard: null));

        var saved = await UserRepository.ById(user.Id);
        Assert.False(saved.Value.Preferences.NutritionModule);
        Assert.True(saved.Value.Preferences.HideSensitiveNumbers);
        Assert.True(saved.Value.Preferences.CardioModule);
        Assert.True(saved.Value.ShowOnLeaderboard);
        Assert.Equal(saved.Value.Preferences, output.Preferences);
    }

    [Fact]
    public async Task Update_can_change_leaderboard_visibility_on_the_same_page()
    {
        var user = await SeedUser();

        var output = await BuildUpdate(StubCurrentUser.With(user.Id)).Execute(
            new UpdateUserPreferencesInput(new PreferenceChanges(), ShowOnLeaderboard: false));

        Assert.False(output.ShowOnLeaderboard);
        Assert.False((await UserRepository.ById(user.Id)).Value.ShowOnLeaderboard);
    }

    [Fact]
    public async Task Both_throw_for_a_missing_user()
    {
        await Assert.ThrowsAsync<UserNotFoundException>(() =>
            new GetUserPreferences(UnitOfWork, StubCurrentUser.Random()).Execute(new GetUserPreferencesInput()));
        await Assert.ThrowsAsync<UserNotFoundException>(() =>
            BuildUpdate(StubCurrentUser.Random()).Execute(new UpdateUserPreferencesInput(new PreferenceChanges(), null)));
    }
}

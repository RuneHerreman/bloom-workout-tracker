using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Domain.Users.DomainEvents;

namespace UnitTests.Domain.Users;

public sealed class UserTests
{
    [Fact]
    public void Create_WithValidInput_ShouldInitializeAndRaiseEvent()
    {
        User user = User.Create("user@example.com", "alice", "hashed-password", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));

        Assert.Equal("user@example.com", user.Email.Value);
        Assert.Equal("alice", user.Username?.Value);
        Assert.Equal("hashed-password", user.HashedPassword.Value);
        Assert.Equal("Alice", user.FirstName);
        Assert.Equal("Smith", user.LastName);
        Assert.Equal(72.5m, user.Weight);
        Assert.Equal(180, user.Height);
        Assert.Equal(4, user.ActiveDays);
        Assert.Single(user.DomainEvents);
        Assert.IsType<UserRegistered>(user.DomainEvents.First());
    }

    [Fact]
    public void Create_WithProvidedId_ShouldUseId()
    {
        UserId id = EntityId.New<UserId>();

        User user = User.Create("user@example.com", "alice", "hashed-password", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1), id);

        Assert.Equal(id, user.Id);
    }

    [Fact]
    public void ChangePassword_ShouldReplaceHashedPassword()
    {
        User user = User.Create("user@example.com", "alice", "old-hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));

        user.ChangePassword("new-hash");

        Assert.Equal("new-hash", user.HashedPassword.Value);
    }

    [Fact]
    public void Register_takes_an_email_and_a_password_and_leaves_the_rest_unknown()
    {
        var user = User.Register("user@example.com", "hashed-password");

        Assert.Equal("user@example.com", user.Email.Value);
        Assert.Null(user.Username);
        Assert.Null(user.Weight);
        Assert.Null(user.Height);
        Assert.Null(user.BirthDate);
        Assert.Null(user.AgeOn(new DateOnly(2026, 6, 1)));
        Assert.Equal(0, user.ActiveDays);
        Assert.False(user.ShowOnLeaderboard);
        Assert.IsType<UserRegistered>(Assert.Single(user.DomainEvents));
    }

    [Fact]
    public void AgeOn_counts_full_years()
    {
        var user = User.Create("user@example.com", null, "hashed-password", "", "", null, null, 0, new DateOnly(1990, 6, 2));

        Assert.Equal(35, user.AgeOn(new DateOnly(2026, 6, 1)));
        Assert.Equal(36, user.AgeOn(new DateOnly(2026, 6, 2)));
    }

    [Theory]
    [InlineData("Alice", "alice1", "Alice")]
    [InlineData(" ", "alice1", "alice1")]
    [InlineData("", null, "")]
    public void CallName_is_the_first_name_else_the_username_else_nothing(string firstName, string? username, string expected) =>
        Assert.Equal(expected, User.Create("user@example.com", username, "hashed-password", firstName, "", null, null, 0, null).CallName);

    [Fact]
    public void The_leaderboard_needs_a_username_and_keeps_needing_it()
    {
        var user = User.Register("user@example.com", "hashed-password");
        Assert.Throws<ArgumentException>(() => user.SetLeaderboardVisibility(true));

        var named = User.Create("user@example.com", "alice", "hashed-password", "", "", null, null, 0, null);
        named.SetLeaderboardVisibility(true);
        Assert.Throws<ArgumentException>(() => named.UpdateInfo("user@example.com", null, "", "", null, null, 0, null));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void Create_WithNonPositiveWeight_ShouldThrow(double weight)
    {
        Assert.Throws<ArgumentException>(
            () => User.Create("user@example.com", "alice", "hashed-password", "Alice", "Smith", (decimal)weight, 180, 4, new DateOnly(1990, 1, 1)));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void Create_WithNonPositiveHeight_ShouldThrow(int height)
    {
        Assert.Throws<ArgumentException>(
            () => User.Create("user@example.com", "alice", "hashed-password", "Alice", "Smith", 72.5m, height, 4, new DateOnly(1990, 1, 1)));
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(8)]
    public void Create_WithActiveDaysOutOfRange_ShouldThrow(int activeDays)
    {
        Assert.Throws<ArgumentException>(
            () => User.Create("user@example.com", "alice", "hashed-password", "Alice", "Smith", 72.5m, 180, activeDays, new DateOnly(1990, 1, 1)));
    }

    [Fact]
    public void UpdateInfo_WithValidInput_ShouldReplaceFieldsAndRaiseEvent()
    {
        User user = User.Create("user@example.com", "alice", "hashed-password", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        user.ClearDomainEvents();

        user.UpdateInfo("new@example.com", "alice2", "Alicia", "Jones", 75m, 181, 5, new DateOnly(1990, 1, 1));

        Assert.Equal("new@example.com", user.Email.Value);
        Assert.Equal("alice2", user.Username?.Value);
        Assert.Equal("Alicia", user.FirstName);
        Assert.Equal("Jones", user.LastName);
        Assert.Equal(75m, user.Weight);
        Assert.Equal(181, user.Height);
        Assert.Equal(5, user.ActiveDays);
        Assert.Single(user.DomainEvents);
        Assert.IsType<UserUpdated>(user.DomainEvents.First());
    }

    [Fact]
    public void UpdateInfo_WithInvalidEmail_ShouldThrow()
    {
        User user = User.Create("user@example.com", "alice", "hashed-password", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));

        Assert.Throws<ArgumentException>(
            () => user.UpdateInfo("not-an-email", "alice", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1)));
    }

    [Fact]
    public void Create_ShouldStayOffTheLeaderboardUntilAsked()
    {
        User user = User.Create("user@example.com", "alice", "hashed-password", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));

        Assert.False(user.ShowOnLeaderboard);
    }

    [Fact]
    public void SetLeaderboardVisibility_WhenChanged_ShouldUpdateAndRaiseEvent()
    {
        User user = User.Create("user@example.com", "alice", "hashed-password", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        user.ClearDomainEvents();

        user.SetLeaderboardVisibility(true);

        Assert.True(user.ShowOnLeaderboard);
        Assert.IsType<UserUpdated>(Assert.Single(user.DomainEvents));
    }

    [Fact]
    public void SetLeaderboardVisibility_WhenUnchanged_ShouldNotRaiseEvent()
    {
        User user = User.Create("user@example.com", "alice", "hashed-password", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        user.ClearDomainEvents();

        user.SetLeaderboardVisibility(false);

        Assert.False(user.ShowOnLeaderboard);
        Assert.Empty(user.DomainEvents);
    }
}

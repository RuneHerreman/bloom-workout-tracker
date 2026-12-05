using Bloom.Application.Contracts;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.LoggedWorkouts;

public sealed class CreateLoggedWorkoutTests : ApplicationTestBase
{
    private static CreateLoggedWorkoutInput BuildInput()
    {
        return new CreateLoggedWorkoutInput(
            "Test Workout",
            [
                new LoggedExerciseInput(
                    Guid.NewGuid(),
                    0,
                    [
                        new LoggedSetInput("Strength", 0, null, null, null, 8, 60m, "Kg", 2)
                    ])
            ]);
    }

    [Fact]
    public async Task Execute_WithSupersetExercises_StoresTheGroupingOnTheLoggedWorkout()
    {
        User user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        var useCase = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<CreateLoggedWorkout>(), Routes);
        LoggedSetInput[] sets = [new("Strength", 0, null, null, null, 8, 60m, "Kg", null)];

        var output = await useCase.Execute(new CreateLoggedWorkoutInput("Arms",
        [
            new LoggedExerciseInput(Guid.NewGuid(), 0, [.. sets], Group: new ExerciseGroupInput("A", 1)),
            new LoggedExerciseInput(Guid.NewGuid(), 1, [.. sets], Group: new ExerciseGroupInput("A", 2)),
            new LoggedExerciseInput(Guid.NewGuid(), 2, [.. sets]),
        ]));

        var saved = await LoggedWorkoutRepository.ById(EntityId.New<Bloom.Domain.LoggedWorkouts.LoggedWorkoutId>(output.LoggedWorkoutId));
        Assert.Equal(["A1", "A2", null], saved.Value.LoggedExercises.Select(e => e.Group?.Label));
    }

    [Fact]
    public async Task Execute_WithAGroupOfOne_IsRejected()
    {
        User user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        var useCase = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<CreateLoggedWorkout>(), Routes);

        await Assert.ThrowsAsync<ArgumentException>(() => useCase.Execute(new CreateLoggedWorkoutInput("Arms",
        [
            new LoggedExerciseInput(Guid.NewGuid(), 0, [new("Strength", 0, null, null, null, 8, 60m, "Kg", null)], Group: new ExerciseGroupInput("A", 1)),
        ])));
    }

    [Fact]
    public async Task Execute_WithExistingUser_ShouldCreateLoggedWorkout()
    {
        User user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        var useCase = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<CreateLoggedWorkout>(), Routes);

        var output = await useCase.Execute(BuildInput());

        Assert.NotEqual(Guid.Empty, output.LoggedWorkoutId);
        var saved = await LoggedWorkoutRepository.ById(EntityId.New<Bloom.Domain.LoggedWorkouts.LoggedWorkoutId>(output.LoggedWorkoutId));
        Assert.True(saved.HasValue);
    }

    [Fact]
    public async Task Execute_RetriedWithTheSameClientId_ReturnsTheExistingWorkoutInsteadOfADuplicate()
    {
        User user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        var useCase = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<CreateLoggedWorkout>(), Routes);
        var clientId = Guid.NewGuid();

        var first = await useCase.Execute(BuildInput() with { ClientId = clientId });
        var retry = await useCase.Execute(BuildInput() with { ClientId = clientId });

        Assert.Equal(first.LoggedWorkoutId, retry.LoggedWorkoutId);
        var stored = await LoggedWorkoutRepository.ByClientId(user.Id, clientId);
        Assert.Equal(first.LoggedWorkoutId, stored.Value.Id.Value);
    }

    [Fact]
    public async Task Execute_WithoutAClientId_CreatesANewWorkoutEachTime()
    {
        User user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        var useCase = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<CreateLoggedWorkout>(), Routes);

        var first = await useCase.Execute(BuildInput());
        var second = await useCase.Execute(BuildInput());

        Assert.NotEqual(first.LoggedWorkoutId, second.LoggedWorkoutId);
    }

    [Fact]
    public async Task Execute_TheSameClientIdFromAnotherUser_IsAnotherWorkout()
    {
        User alice = User.Create("alice@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        User bob = User.Create("bob@example.com", "bob", "hash", "Bob", "Jones", 80m, 185, 4, new DateOnly(1991, 1, 1));
        await UserRepository.Save(alice);
        await UserRepository.Save(bob);
        var clientId = Guid.NewGuid();

        var a = await new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(alice.Id), CreateLogger<CreateLoggedWorkout>(), Routes)
            .Execute(BuildInput() with { ClientId = clientId });
        var b = await new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(bob.Id), CreateLogger<CreateLoggedWorkout>(), Routes)
            .Execute(BuildInput() with { ClientId = clientId });

        Assert.NotEqual(a.LoggedWorkoutId, b.LoggedWorkoutId);
    }

    [Fact]
    public async Task Execute_WithMissingUser_ShouldThrow()
    {
        var useCase = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.Random(), CreateLogger<CreateLoggedWorkout>(), Routes);

        await Assert.ThrowsAsync<UserNotFoundException>(
            () => useCase.Execute(BuildInput()));
    }
}

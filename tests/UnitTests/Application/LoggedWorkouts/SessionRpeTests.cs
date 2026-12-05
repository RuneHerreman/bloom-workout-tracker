using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.LoggedWorkouts;

public sealed class SessionRpeTests : ApplicationTestBase
{
    private static List<LoggedExerciseInput> Exercises() =>
        [new LoggedExerciseInput(Guid.NewGuid(), 0, [new LoggedSetInput("Strength", 0, null, null, null, 8, 60m, "Kg", 2)])];

    private async Task<User> SeedUser()
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        return user;
    }

    private async Task<LoggedWorkout> SeedWorkout(UserId userId, int? rpe = null)
    {
        var workout = LoggedWorkout.Create(userId, "Test",
            [LoggedExercise.Create(EntityId.New<ExerciseId>(), 0, [LoggedSet.CreateStrength(0, 8, 60m, WeightUnit.Kg, 2)])],
            sessionRpe: rpe.HasValue ? SessionRpe.Create(rpe.Value) : null);
        await LoggedWorkoutRepository.Save(workout);
        return workout;
    }

    [Fact]
    public async Task Create_WithRpe_ShouldStoreIt()
    {
        var user = await SeedUser();
        var useCase = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<CreateLoggedWorkout>(), Routes);

        var output = await useCase.Execute(new CreateLoggedWorkoutInput("Run", Exercises(), SessionRpe: 7));

        var saved = await LoggedWorkoutRepository.ById(EntityId.New<LoggedWorkoutId>(output.LoggedWorkoutId));
        Assert.Equal(7, saved.Value.SessionRpe!.Value);
    }

    [Fact]
    public async Task Create_WithoutRpe_ShouldLeaveItNull()
    {
        var user = await SeedUser();
        var useCase = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<CreateLoggedWorkout>(), Routes);

        var output = await useCase.Execute(new CreateLoggedWorkoutInput("Run", Exercises()));

        var saved = await LoggedWorkoutRepository.ById(EntityId.New<LoggedWorkoutId>(output.LoggedWorkoutId));
        Assert.Null(saved.Value.SessionRpe);
    }

    [Fact]
    public async Task Create_WithRpeOf11_ShouldBeRejectedByTheDomain()
    {
        var user = await SeedUser();
        var useCase = new CreateLoggedWorkout(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<CreateLoggedWorkout>(), Routes);

        await Assert.ThrowsAsync<ArgumentException>(
            () => useCase.Execute(new CreateLoggedWorkoutInput("Run", Exercises(), SessionRpe: 11)));
    }

    [Fact]
    public async Task Update_WithRpe_ShouldReplaceIt()
    {
        var userId = EntityId.New<UserId>();
        var workout = await SeedWorkout(userId, 3);
        var useCase = new UpdateLoggedWorkout(UnitOfWork, StubCurrentUser.With(userId), CreateLogger<UpdateLoggedWorkout>(), Routes);

        await useCase.Execute(new UpdateLoggedWorkoutInput(workout.Id.Value, "Test", DateTime.UtcNow, Exercises(), SessionRpe: 9));

        Assert.Equal(9, (await LoggedWorkoutRepository.ById(workout.Id)).Value.SessionRpe!.Value);
    }

    [Fact]
    public async Task Rate_ShouldSetAndThenClearTheRating()
    {
        var userId = EntityId.New<UserId>();
        var workout = await SeedWorkout(userId);
        var useCase = new RateLoggedWorkoutSession(UnitOfWork, StubCurrentUser.With(userId), CreateLogger<RateLoggedWorkoutSession>());

        await useCase.Execute(new RateLoggedWorkoutSessionInput(workout.Id.Value, 6));
        Assert.Equal(6, (await LoggedWorkoutRepository.ById(workout.Id)).Value.SessionRpe!.Value);

        await useCase.Execute(new RateLoggedWorkoutSessionInput(workout.Id.Value, null));
        Assert.Null((await LoggedWorkoutRepository.ById(workout.Id)).Value.SessionRpe);
    }

    [Fact]
    public async Task Rate_WithRpeOf11_ShouldThrow()
    {
        var userId = EntityId.New<UserId>();
        var workout = await SeedWorkout(userId);
        var useCase = new RateLoggedWorkoutSession(UnitOfWork, StubCurrentUser.With(userId), CreateLogger<RateLoggedWorkoutSession>());

        await Assert.ThrowsAsync<ArgumentException>(
            () => useCase.Execute(new RateLoggedWorkoutSessionInput(workout.Id.Value, 11)));
    }

    [Fact]
    public async Task Rate_ForAnotherUsersWorkout_ShouldThrow()
    {
        var workout = await SeedWorkout(EntityId.New<UserId>());
        var useCase = new RateLoggedWorkoutSession(UnitOfWork, StubCurrentUser.Random(), CreateLogger<RateLoggedWorkoutSession>());

        await Assert.ThrowsAsync<LoggedWorkoutAccessDeniedException>(
            () => useCase.Execute(new RateLoggedWorkoutSessionInput(workout.Id.Value, 5)));
    }

    [Fact]
    public async Task Rate_ForMissingWorkout_ShouldThrow()
    {
        var useCase = new RateLoggedWorkoutSession(UnitOfWork, StubCurrentUser.Random(), CreateLogger<RateLoggedWorkoutSession>());

        await Assert.ThrowsAsync<LoggedWorkoutNotFoundException>(
            () => useCase.Execute(new RateLoggedWorkoutSessionInput(Guid.NewGuid(), 5)));
    }
}

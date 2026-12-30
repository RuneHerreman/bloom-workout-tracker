using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.LoggedWorkouts;

public sealed class UpdateLoggedWorkoutTests : ApplicationTestBase
{
    private async Task<LoggedWorkout> SeedLoggedWorkout(UserId userId)
    {
        var workout = LoggedWorkout.Create(userId,
            "Test Workout",
        [
            LoggedExercise.Create(
                EntityId.New<ExerciseId>(),
                0,
                [LoggedSet.CreateStrength(0, 8, 60m, WeightUnit.Kg, 2)])
        ]);

        await LoggedWorkoutRepository.Save(workout);
        return workout;
    }

    [Fact]
    public async Task Execute_WithOwnedWorkout_ShouldUpdate()
    {
        UserId userId = EntityId.New<UserId>();
        var workout = await SeedLoggedWorkout(userId);
        var useCase = new UpdateLoggedWorkout(UnitOfWork, StubCurrentUser.With(userId), CreateLogger<UpdateLoggedWorkout>(), Routes);

        DateTime newDate = DateTime.UtcNow.AddDays(-1);
        var input = new UpdateLoggedWorkoutInput(
            workout.Id.Value,
            "Updated Workout",
            newDate,
            [
                new LoggedExerciseInput(
                    Guid.NewGuid(),
                    0,
                    [new LoggedSetInput("Cardio", 0, TimeSpan.FromMinutes(20), 5m, "Km", null, null, null, null)])
            ]);

        var output = await useCase.Execute(input);

        Assert.Equal(workout.Id.Value, output.LoggedWorkoutId);
        var saved = await LoggedWorkoutRepository.ById(workout.Id);
        Assert.True(saved.HasValue);
        Assert.Equal(newDate, saved.Value.LoggedAt);
        Assert.Equal("Updated Workout", saved.Value.Name);
        Assert.Null(saved.Value.Note);
    }

    [Fact]
    public async Task Execute_WithMissingWorkout_ShouldThrow()
    {
        var useCase = new UpdateLoggedWorkout(UnitOfWork, StubCurrentUser.Random(), CreateLogger<UpdateLoggedWorkout>(), Routes);
        var input = new UpdateLoggedWorkoutInput(
            Guid.NewGuid(),
            "Updated Workout",
            DateTime.UtcNow,
            [
                new LoggedExerciseInput(
                    Guid.NewGuid(), 0,
                    [new LoggedSetInput("Strength", 0, null, null, null, 5, 50m, "Kg", 1)])
            ]);

        await Assert.ThrowsAsync<LoggedWorkoutNotFoundException>(() => useCase.Execute(input));
    }

    [Fact]
    public async Task Execute_WithUnauthorizedUser_ShouldThrow()
    {
        UserId ownerId = EntityId.New<UserId>();
        var workout = await SeedLoggedWorkout(ownerId);
        var useCase = new UpdateLoggedWorkout(UnitOfWork, StubCurrentUser.Random(), CreateLogger<UpdateLoggedWorkout>(), Routes);

        var input = new UpdateLoggedWorkoutInput(
            workout.Id.Value,
            "Updated Workout",
            DateTime.UtcNow,
            [
                new LoggedExerciseInput(
                    Guid.NewGuid(), 0,
                    [new LoggedSetInput("Strength", 0, null, null, null, 5, 50m, "Kg", 1)])
            ]);

        await Assert.ThrowsAsync<LoggedWorkoutAccessDeniedException>(() => useCase.Execute(input));
    }

    [Fact]
    public async Task The_kind_is_kept_when_left_out_and_changed_when_given()
    {
        var userId = EntityId.New<UserId>();
        var workout = await SeedLoggedWorkout(userId);
        var useCase = new UpdateLoggedWorkout(UnitOfWork, StubCurrentUser.With(userId), CreateLogger<UpdateLoggedWorkout>(), Routes);
        var input = new UpdateLoggedWorkoutInput(workout.Id.Value, "Ride", DateTime.UtcNow, []);

        await useCase.Execute(input with { Kind = WorkoutKind.Everyday });
        Assert.Equal(WorkoutKind.Everyday, workout.Kind);
        await useCase.Execute(input);
        Assert.Equal(WorkoutKind.Everyday, workout.Kind);
    }

    [Fact]
    public async Task Only_the_owner_switches_the_kind()
    {
        var userId = EntityId.New<UserId>();
        var workout = await SeedLoggedWorkout(userId);
        var input = new SetWorkoutKindInput(workout.Id.Value, WorkoutKind.Everyday);

        await Assert.ThrowsAsync<LoggedWorkoutAccessDeniedException>(() =>
            new SetWorkoutKind(UnitOfWork, StubCurrentUser.With(EntityId.New<UserId>())).Execute(input));
        await Assert.ThrowsAsync<LoggedWorkoutNotFoundException>(() =>
            new SetWorkoutKind(UnitOfWork, StubCurrentUser.With(userId)).Execute(input with { LoggedWorkoutId = Guid.NewGuid() }));
        Assert.Equal(WorkoutKind.Workout, workout.Kind);

        await new SetWorkoutKind(UnitOfWork, StubCurrentUser.With(userId)).Execute(input);
        Assert.Equal(WorkoutKind.Everyday, workout.Kind);
    }
}

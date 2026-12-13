using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.LoggedWorkouts;

/// <summary>Cleaning up many logs at once, e.g. after a source logged its whole history.</summary>
public sealed class DeleteLoggedWorkoutsTests : ApplicationTestBase
{
    private async Task<LoggedWorkout> Seed(UserId userId)
    {
        var workout = LoggedWorkout.Create(userId, "Walk",
            [LoggedExercise.Create(EntityId.New<ExerciseId>(), 0, [LoggedSet.CreateStrength(0, 8, 60m, WeightUnit.Kg, 2)])]);
        await LoggedWorkoutRepository.Save(workout);
        return workout;
    }

    private DeleteLoggedWorkouts UseCase(UserId userId) => new(UnitOfWork, StubCurrentUser.With(userId), CreateLogger<DeleteLoggedWorkouts>());

    [Fact]
    public async Task Deletes_your_own_and_skips_someone_elses_and_missing_ids()
    {
        UserId me = EntityId.New<UserId>(), other = EntityId.New<UserId>();
        var a = await Seed(me);
        var b = await Seed(me);
        var keep = await Seed(me);
        var theirs = await Seed(other);

        var output = await UseCase(me).Execute(new DeleteLoggedWorkoutsInput([a.Id.Value, b.Id.Value, b.Id.Value, theirs.Id.Value, Guid.NewGuid()]));

        Assert.Equal(2, output.Deleted);
        Assert.False(await LoggedWorkoutRepository.Exists(a.Id));
        Assert.False(await LoggedWorkoutRepository.Exists(b.Id));
        Assert.True(await LoggedWorkoutRepository.Exists(keep.Id));
        Assert.True(await LoggedWorkoutRepository.Exists(theirs.Id));
    }

    [Fact]
    public async Task More_than_the_limit_at_once_is_refused()
    {
        var ids = Enumerable.Range(0, DeleteLoggedWorkouts.MaxPerRequest + 1).Select(_ => Guid.NewGuid()).ToList();

        await Assert.ThrowsAsync<ArgumentException>(() => UseCase(EntityId.New<UserId>()).Execute(new DeleteLoggedWorkoutsInput(ids)));
    }
}

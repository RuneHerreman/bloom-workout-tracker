using Bloom.Application.Contracts;
using Bloom.Application.Exercises;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Exercises;

public sealed class SetExerciseWeightStepTests : ApplicationTestBase
{
    private static readonly Guid Curl = Guid.NewGuid();

    [Fact]
    public async Task Stores_the_step_for_the_user_and_null_forgets_it()
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
        await UserRepository.Save(user);
        var useCase = new SetExerciseWeightStep(UnitOfWork, StubCurrentUser.With(user.Id),
            new MockSearchExerciseCatalogQuery([new ExerciseData { Id = Curl, Name = "Curl" }]));

        await useCase.Execute(new SetExerciseWeightStepInput(Curl, 2));
        Assert.Equal(2, (await UserRepository.ById(user.Id)).Value.Preferences.ExerciseWeightSteps[Curl]);

        await useCase.Execute(new SetExerciseWeightStepInput(Curl, null));
        Assert.Empty((await UserRepository.ById(user.Id)).Value.Preferences.ExerciseWeightSteps);

        await Assert.ThrowsAsync<ExerciseNotFoundException>(() => useCase.Execute(new SetExerciseWeightStepInput(Guid.NewGuid(), 2)));
    }
}

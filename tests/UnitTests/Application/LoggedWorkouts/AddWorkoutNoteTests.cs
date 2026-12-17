using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Shared;

namespace UnitTests.Application.LoggedWorkouts;

public sealed class AddWorkoutNoteTests : ApplicationTestBase
{
    [Fact]
    public async Task Someone_elses_workout_is_refused()
    {
        var log = LoggedWorkout.Create(EntityId.New<UserId>(), "Theirs", [], "Theirs");
        await LoggedWorkoutRepository.Save(log);
        var me = UnitTests.Application.Mocks.StubCurrentUser.With(Guid.NewGuid());

        await Assert.ThrowsAsync<LoggedWorkoutAccessDeniedException>(
            () => new AddWorkoutNote(UnitOfWork, me).Execute(new AddWorkoutNoteInput(log.Id.Value, "Mine now")));

        Assert.Equal("Theirs", log.Note);
    }
}

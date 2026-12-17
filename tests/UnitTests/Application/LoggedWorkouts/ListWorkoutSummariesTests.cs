using Bloom.Application.Contracts;
using Bloom.Application.LoggedWorkouts;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Exercises;
using UnitTests.Application.Mocks;
using UnitTests.Application.Users;

namespace UnitTests.Application.LoggedWorkouts;

public sealed class ListWorkoutSummariesTests
{
    private static readonly Guid User = Guid.NewGuid();

    private static LoggedWorkoutData Workout(Guid owner, int day, string name) =>
        new() { Id = Guid.NewGuid(), UserId = owner, Name = name, LoggedAt = new DateTime(2026, 12, day, 18, 0, 0, DateTimeKind.Utc) };

    private static ListWorkoutSummaries UseCase(params LoggedWorkoutData[] logs) =>
        new(StubCurrentUser.With(User), new MockFindLoggedWorkoutsQuery(logs), new MockSearchExerciseCatalogQuery([]));

    [Fact]
    public async Task Lists_your_own_newest_first_up_to_the_limit()
    {
        var output = await UseCase(Workout(User, 1, "Push"), Workout(User, 3, "Legs"), Workout(Guid.NewGuid(), 4, "Not yours"))
            .Execute(new ListWorkoutSummariesInput(null, null, null, 1));

        Assert.Equal("Legs", Assert.Single(output.Workouts).Name);
        Assert.Equal(2, output.Total);
    }

    [Fact]
    public async Task An_unknown_type_is_refused() =>
        await Assert.ThrowsAsync<BloomGeneralException>(() => UseCase().Execute(new ListWorkoutSummariesInput(null, null, "Yoga")));
}

using Bloom.Application.Contracts;
using Bloom.Application.LoggedWorkouts;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Exercises;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;
using UnitTests.Application.Users;

namespace UnitTests.Application.LoggedWorkouts;

public sealed class ListWorkoutSummariesTests : ApplicationTestBase
{
    private static readonly Guid User = Guid.NewGuid();

    private static LoggedWorkoutData Workout(Guid owner, int day, string name) =>
        new() { Id = Guid.NewGuid(), UserId = owner, Name = name, LoggedAt = new DateTime(2026, 12, day, 18, 0, 0, DateTimeKind.Utc) };

    private ListWorkoutSummaries UseCase(params LoggedWorkoutData[] logs) =>
        new(UnitOfWork, StubCurrentUser.With(User), new MockFindLoggedWorkoutsQuery(logs), new MockSearchExerciseCatalogQuery([]));

    [Fact]
    public async Task Lists_your_own_newest_first_up_to_the_limit()
    {
        var output = await UseCase(Workout(User, 1, "Push"), Workout(User, 3, "Legs"), Workout(Guid.NewGuid(), 4, "Not yours"))
            .Execute(new ListWorkoutSummariesInput(null, null, null, 1));

        Assert.Equal("Legs", Assert.Single(output.Workouts).Name);
        Assert.Equal(2, output.Total);
    }

    [Fact]
    public async Task A_day_is_the_users_own_not_the_servers()
    {
        var user = Bloom.Domain.Users.User.Register("brussels@example.com", "hash");
        user.SetTimeZone("Europe/Brussels");
        await UserRepository.Save(user);
        LoggedWorkoutData At(string name, int day, int hour) =>
            new() { Id = Guid.NewGuid(), UserId = user.Id.Value, Name = name, LoggedAt = new DateTime(2026, 12, day, hour, 30, 0, DateTimeKind.Utc) };
        var list = new ListWorkoutSummaries(UnitOfWork, StubCurrentUser.With(user.Id),
            new MockFindLoggedWorkoutsQuery([At("Evening before", 2, 22), At("Just after midnight", 2, 23), At("Late", 3, 22), At("Next day", 3, 23)]),
            new MockSearchExerciseCatalogQuery([]));

        var output = await list.Execute(new ListWorkoutSummariesInput(new DateOnly(2026, 12, 3), new DateOnly(2026, 12, 3), null));

        Assert.Equal(["Late", "Just after midnight"], output.Workouts.Select(w => w.Name));
    }

    [Fact]
    public async Task An_unknown_type_is_refused() =>
        await Assert.ThrowsAsync<BloomGeneralException>(() => UseCase().Execute(new ListWorkoutSummariesInput(null, null, "Yoga")));
}

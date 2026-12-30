using System.Linq.Expressions;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using UnitTests.Application.Mocks;

namespace UnitTests.Application.LoggedWorkouts;

public sealed class FindUserLoggedWorkoutsTests
{
    [Fact]
    public async Task Execute_ShouldReturnLogsBelongingToUser()
    {
        Guid userA = Guid.NewGuid();
        Guid userB = Guid.NewGuid();
        var data = new List<LoggedWorkoutData>
        {
            new() { Id = Guid.NewGuid(), UserId = userA },
            new() { Id = Guid.NewGuid(), UserId = userA },
            new() { Id = Guid.NewGuid(), UserId = userB }
        };
        var useCase = new FindUserLoggedWorkouts(
            StubCurrentUser.With(userA),
            new MockFindLoggedWorkoutsQuery(data)
        );

        var output = await useCase.Execute(new FindUserLoggedWorkoutsInput());

        Assert.Equal(2, output.Logs.Count);
        Assert.All(output.Logs, l => Assert.Equal(userA, l.UserId));
    }

    [Fact]
    public async Task Everyday_logs_are_only_there_when_asked_for()
    {
        var user = Guid.NewGuid();
        LoggedWorkoutData[] data = [new() { Id = Guid.NewGuid(), UserId = user, Name = "Run" }, new() { Id = Guid.NewGuid(), UserId = user, Name = "To school", Kind = WorkoutKind.Everyday }];
        var useCase = new FindUserLoggedWorkouts(StubCurrentUser.With(user), new MockFindLoggedWorkoutsQuery(data));

        async Task<IEnumerable<string>> Names(FindUserLoggedWorkoutsInput input) => (await useCase.Execute(input)).Logs.Select(l => l.Name);
        Assert.Equal(["Run"], await Names(new FindUserLoggedWorkoutsInput()));
        Assert.Equal(["To school"], await Names(new FindUserLoggedWorkoutsInput(Kinds: WorkoutKinds.Everyday)));
        Assert.Equal(["Run", "To school"], await Names(new FindUserLoggedWorkoutsInput(Kinds: WorkoutKinds.All)));
    }
}

public sealed class MockFindLoggedWorkoutsQuery(IEnumerable<LoggedWorkoutData> data) : IFindLoggedWorkoutsQuery
{
    public Task<IReadOnlyList<LoggedWorkoutData>> FetchWithTracks(
        WorkoutKinds kinds, Expression<Func<LoggedWorkoutData, bool>> filter, CancellationToken ct = default) => Fetch(kinds, filter, ct);

    private readonly List<LoggedWorkoutData> _data = data.ToList();

    public Task<IReadOnlyList<WorkoutWhenData>> FetchWhen(Guid userId, WorkoutKinds kinds, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<WorkoutWhenData>>([.. _data.Where(w => w.UserId == userId && kinds.Include(w.Kind)).OrderByDescending(w => w.LoggedAt).Select(w => new WorkoutWhenData(w.Name, w.LoggedAt))]);

    public Task<IReadOnlyList<LoggedWorkoutData>> Fetch(WorkoutKinds kinds, Expression<Func<LoggedWorkoutData, bool>> filter, CancellationToken ct = default)
    {
        IReadOnlyList<LoggedWorkoutData> filtered = _data.Where(w => kinds.Include(w.Kind)).AsQueryable().Where(filter).ToList();
        return Task.FromResult(filtered);
    }
}

using Aornis;
using Bloom.Domain.Users;
using Bloom.Domain.WorkoutTemplates;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryWorkoutTemplateRepository : IWorkoutTemplateRepository
{
    private readonly Dictionary<WorkoutTemplateId, WorkoutTemplate> _store = new();

    public Task<bool> Exists(WorkoutTemplateId id)
        => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<WorkoutTemplate>> ById(WorkoutTemplateId id)
    {
        ByIdCalls++;
        _store.TryGetValue(id, out WorkoutTemplate? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public int ByIdCalls { get; private set; }
    public int ByIdsCalls { get; private set; }

    public Task<IReadOnlyList<WorkoutTemplate>> ByIds(UserId userId, IReadOnlyCollection<WorkoutTemplateId> ids, CancellationToken ct = default)
    {
        ByIdsCalls++;
        return Task.FromResult<IReadOnlyList<WorkoutTemplate>>([.. _store.Values.Where(t => t.UserId == userId && ids.Contains(t.Id))]);
    }

    public Task Save(WorkoutTemplate aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(WorkoutTemplate aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }
}

using Aornis;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryTrainingProgramRepository : ITrainingProgramRepository
{
    private readonly Dictionary<TrainingProgramId, TrainingProgram> _store = [];

    public Task<bool> Exists(TrainingProgramId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<TrainingProgram>> ById(TrainingProgramId id)
    {
        _store.TryGetValue(id, out TrainingProgram? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(TrainingProgram aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(TrainingProgram aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<TrainingProgram>> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<TrainingProgram>>([.. _store.Values.Where(p => p.UserId == userId)]);
}

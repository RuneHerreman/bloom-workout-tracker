using Aornis;
using Bloom.Domain.Insights;
using Bloom.Domain.Users;

namespace UnitTests.Application.Mocks;

public sealed class InMemoryInsightFeedbackRepository : IInsightFeedbackRepository
{
    private readonly Dictionary<InsightFeedbackId, InsightFeedback> _store = [];

    public Task<bool> Exists(InsightFeedbackId id) => Task.FromResult(_store.ContainsKey(id));

    public Task<Optional<InsightFeedback>> ById(InsightFeedbackId id)
    {
        _store.TryGetValue(id, out InsightFeedback? entity);
        return Task.FromResult(Optional.Of(entity));
    }

    public Task Save(InsightFeedback aggregateRoot)
    {
        _store[aggregateRoot.Id] = aggregateRoot;
        return Task.CompletedTask;
    }

    public Task Remove(InsightFeedback aggregateRoot)
    {
        _store.Remove(aggregateRoot.Id);
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<InsightFeedback>> ForUser(UserId userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<InsightFeedback>>([.. _store.Values.Where(f => f.UserId == userId)]);
}

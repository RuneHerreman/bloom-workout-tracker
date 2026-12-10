using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;

namespace UnitTests.Application.Mocks;

/// <summary>Serves the sets a test hands it for any user, oldest first like the real query.</summary>
public sealed class FakeTrainingSetsQuery(IEnumerable<TrainingSetData> sets) : ITrainingSetsQuery
{
    public Task<IReadOnlyList<TrainingSetData>> Fetch(Guid userId, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<TrainingSetData>>(sets.OrderBy(s => s.LoggedAt).ToList());
}

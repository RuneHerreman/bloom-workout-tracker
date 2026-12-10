using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;

namespace UnitTests.Application.Mocks;

/// <summary>Serves whatever the test put in, cut off at <c>from</c> like the real query.</summary>
public sealed class FakeTrainingSetsQuery(params IEnumerable<TrainingSetData> sets) : ITrainingSetsQuery
{
    public List<TrainingSetData> Sets { get; } = [.. sets];
    public int Calls { get; private set; }

    public Task<IReadOnlyList<TrainingSetData>> Fetch(Guid userId, DateTime? from, CancellationToken ct = default)
    {
        Calls++;
        return Task.FromResult<IReadOnlyList<TrainingSetData>>([.. Sets.Where(s => from is null || s.LoggedAt >= from).OrderBy(s => s.LoggedAt)]);
    }
}

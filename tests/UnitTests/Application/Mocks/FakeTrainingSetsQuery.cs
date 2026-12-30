using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace UnitTests.Application.Mocks;

/// <summary>Serves whatever the test put in, cut off at <c>from</c> like the real query.</summary>
public sealed class FakeTrainingSetsQuery(params IEnumerable<TrainingSetData> sets) : ITrainingSetsQuery
{
    public List<TrainingSetData> Sets { get; } = [.. sets];
    /// <summary>Sets of everyday logs: only served when asked for.</summary>
    public List<TrainingSetData> Everyday { get; } = [];
    public int Calls { get; private set; }

    public Task<IReadOnlyList<TrainingSetData>> Fetch(Guid userId, WorkoutKinds kinds, DateTime? from, CancellationToken ct = default)
    {
        Calls++;
        return Task.FromResult<IReadOnlyList<TrainingSetData>>([.. (kinds switch { WorkoutKinds.Workout => Sets, WorkoutKinds.Everyday => Everyday, _ => Sets.Concat(Everyday) }).Where(s => from is null || s.LoggedAt >= from).OrderBy(s => s.LoggedAt)]);
    }
}

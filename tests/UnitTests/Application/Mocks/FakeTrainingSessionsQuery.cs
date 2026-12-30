using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace UnitTests.Application.Mocks;

/// <summary>Serves whatever the test hands it, cut off at <c>before</c> like the real query.</summary>
public sealed class FakeTrainingSessionsQuery(params TrainingSessionData[] sessions) : ITrainingSessionsQuery
{
    public int Calls { get; private set; }

    public Task<IReadOnlyList<TrainingSessionData>> Fetch(Guid userId, WorkoutKinds kinds, DateTime before, CancellationToken ct = default)
    {
        Calls++;
        return Task.FromResult<IReadOnlyList<TrainingSessionData>>([.. sessions.Where(s => kinds.Include(s.Kind) && s.LoggedAt < before).OrderBy(s => s.LoggedAt)]);
    }
}

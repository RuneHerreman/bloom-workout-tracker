using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;

namespace UnitTests.Application.Mocks;

/// <summary>Serves whatever the test hands it, inside the range asked for like the real query.</summary>
public sealed class FakeEnergyWorkoutsQuery(params EnergyWorkoutData[] workouts) : IEnergyWorkoutsQuery
{
    public Task<IReadOnlyList<EnergyWorkoutData>> Fetch(Guid userId, DateTime from, DateTime to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlyList<EnergyWorkoutData>>([.. workouts.Where(w => w.LoggedAt >= from && w.LoggedAt < to)]);
}

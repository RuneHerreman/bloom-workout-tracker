using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace UnitTests.Application.Mocks;

/// <summary>Serves whatever the test hands it, inside the range asked for like the real query.</summary>
public sealed class FakeEnergyWorkoutsQuery(params EnergyWorkoutData[] workouts) : IEnergyWorkoutsQuery
{
    /// <summary>Everyday logs: only served when asked for.</summary>
    public List<EnergyWorkoutData> Everyday { get; } = [];

    public Task<IReadOnlyList<EnergyWorkoutData>> Fetch(Guid userId, WorkoutKinds kinds, DateTime from, DateTime to, CancellationToken ct = default)
    {
        var asked = kinds switch { WorkoutKinds.Workout => workouts, WorkoutKinds.Everyday => Everyday, _ => workouts.Concat(Everyday) };
        return Task.FromResult<IReadOnlyList<EnergyWorkoutData>>([.. asked.Where(w => w.LoggedAt >= from && w.LoggedAt < to)]);
    }
}

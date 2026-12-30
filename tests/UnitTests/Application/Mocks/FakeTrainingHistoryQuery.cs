using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;

namespace UnitTests.Application.Mocks;

/// <summary>Serves whatever the test hands it, cut off at <c>before</c> like the real query.</summary>
public sealed class FakeTrainingHistoryQuery(
    IEnumerable<LoggedWorkoutData> workouts,
    IEnumerable<ExerciseData> exercises,
    int weeklyActiveDaysGoal = 0) : ITrainingHistoryQuery
{
    public Task<TrainingHistoryData> Fetch(Guid userId, WorkoutKinds kinds, DateTime before, CancellationToken ct = default) =>
        Task.FromResult(new TrainingHistoryData(
            workouts.Where(w => w.UserId == userId && kinds.Include(w.Kind) && w.LoggedAt < before).OrderByDescending(w => w.LoggedAt).ToList(),
            exercises.ToList(),
            weeklyActiveDaysGoal));
}

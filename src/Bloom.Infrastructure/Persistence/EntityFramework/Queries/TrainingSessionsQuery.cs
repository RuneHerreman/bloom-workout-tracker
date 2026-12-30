using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

public class TrainingSessionsQuery(QueryDbContext context) : ITrainingSessionsQuery
{
    public async Task<IReadOnlyList<TrainingSessionData>> Fetch(Guid userId, WorkoutKinds kinds, DateTime before, CancellationToken ct = default) =>
        // Counted by the database, so the GPX files inside the exercises are never read.
        await context.LoggedWorkouts(kinds)
            .Where(l => l.UserId == userId && l.LoggedAt < before)
            .OrderBy(l => l.LoggedAt)
            .Select(l => new TrainingSessionData(
                l.Id, l.LoggedAt, l.SessionRpe,
                l.LoggedExercises.SelectMany(e => e.Sets).Count(s => s.Type != ExerciseType.Cardio),
                l.LoggedExercises.SelectMany(e => e.Sets).Where(s => s.Type == ExerciseType.Cardio && s.Duration != null).Sum(s => s.Duration!.Value.TotalSeconds) / 60,
                l.LoggedExercises.SelectMany(e => e.Sets).Count(s => s.Type == ExerciseType.Cardio && s.Duration == null),
                l.EndedAt - l.StartedAt, l.Kind, l.Activity!.AvgHeartRate, l.Activity.ElapsedSeconds))
            .ToListAsync(ct);
}

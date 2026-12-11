using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

public class TrainingHistoryQuery(QueryDbContext context) : ITrainingHistoryQuery
{
    public async Task<TrainingHistoryData> Fetch(Guid userId, DateTime before, CancellationToken ct = default)
    {
        var workouts = await context.LoggedWorkouts
            .Where(l => l.UserId == userId && l.LoggedAt < before)
            .OrderByDescending(l => l.LoggedAt)
            .ToListAsync(ct);

        var exerciseIds = workouts.SelectMany(w => w.LoggedExercises).Select(e => e.ExerciseId).Distinct().ToList();
        var exercises = exerciseIds.Count == 0
            ? []
            : await context.Exercises
                .Where(e => exerciseIds.Contains(e.Id) && (e.OwnerUserId == null || e.OwnerUserId == userId))
                .ToListAsync(ct);

        var goal = await context.Users
            .Where(u => u.Id == userId)
            .Select(u => u.ActiveDays)
            .FirstOrDefaultAsync(ct);

        return new TrainingHistoryData(await BodyweightLoads.Fill(context, workouts, ct), exercises, goal);
    }
}

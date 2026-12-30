using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

/// <remarks>
/// Scoped (one per request or job run). It keeps the last history it read: a year in review asks for the same user's three
/// times, each time up to the same moment or earlier. Only one user's is held, so a job over all users doesn't pile them
/// up. Nothing writes workouts and reads them back through this in one scope.
/// </remarks>
public class TrainingHistoryQuery(QueryDbContext context) : ITrainingHistoryQuery
{
    private (Guid UserId, WorkoutKinds Kinds, DateTime Before, Task<TrainingHistoryData> Read)? _last;

    public async Task<TrainingHistoryData> Fetch(Guid userId, WorkoutKinds kinds, DateTime before, CancellationToken ct = default)
    {
        if (_last is not { } last || last.UserId != userId || last.Kinds != kinds || last.Before < before || last.Read.IsFaulted || last.Read.IsCanceled)
            _last = last = (userId, kinds, before, Read(userId, kinds, before, ct));

        var history = await last.Read;
        return last.Before == before
            ? history
            : history with { Workouts = [.. history.Workouts.Where(w => w.LoggedAt < before)] };
    }

    private async Task<TrainingHistoryData> Read(Guid userId, WorkoutKinds kinds, DateTime before, CancellationToken ct)
    {
        var workouts = await context.LoggedWorkoutsWithoutTracks(kinds)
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

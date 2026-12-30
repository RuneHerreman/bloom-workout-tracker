using System.Linq.Expressions;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

public class FindLoggedWorkoutsQuery(QueryDbContext context) : IFindLoggedWorkoutsQuery
{
    public Task<IReadOnlyList<LoggedWorkoutData>> Fetch(WorkoutKinds kinds, Expression<Func<LoggedWorkoutData, bool>> filter, CancellationToken ct = default) =>
        Read(context.LoggedWorkoutsWithoutTracks(kinds), filter, ct);

    public async Task<IReadOnlyList<WorkoutWhenData>> FetchWhen(Guid userId, WorkoutKinds kinds, CancellationToken ct = default) =>
        await context.LoggedWorkouts(kinds)
            .Where(l => l.UserId == userId)
            .OrderByDescending(l => l.LoggedAt)
            .Select(l => new WorkoutWhenData(l.Name, l.LoggedAt))
            .ToListAsync(ct);

    public Task<IReadOnlyList<LoggedWorkoutData>> FetchWithTracks(WorkoutKinds kinds, Expression<Func<LoggedWorkoutData, bool>> filter, CancellationToken ct = default) =>
        Read(context.LoggedWorkouts(kinds), filter, ct);

    private async Task<IReadOnlyList<LoggedWorkoutData>> Read(
        IQueryable<LoggedWorkoutData> source, Expression<Func<LoggedWorkoutData, bool>> filter, CancellationToken ct)
    {
        var workouts = await source
            .Where(filter)
            .OrderByDescending(l => l.LoggedAt)
            .ToListAsync(ct);
        return await BodyweightLoads.Fill(context, workouts, ct);
    }
}

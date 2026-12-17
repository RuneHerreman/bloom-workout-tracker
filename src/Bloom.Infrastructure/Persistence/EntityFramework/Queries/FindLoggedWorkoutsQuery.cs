using System.Linq.Expressions;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

public class FindLoggedWorkoutsQuery(QueryDbContext context) : IFindLoggedWorkoutsQuery
{
    public Task<IReadOnlyList<LoggedWorkoutData>> Fetch(Expression<Func<LoggedWorkoutData, bool>> filter, CancellationToken ct = default) =>
        Read(context.LoggedWorkoutsWithoutTracks(), filter, ct);

    public Task<IReadOnlyList<LoggedWorkoutData>> FetchWithTracks(Expression<Func<LoggedWorkoutData, bool>> filter, CancellationToken ct = default) =>
        Read(context.LoggedWorkouts, filter, ct);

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

using Aornis;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class LoggedWorkoutRepository(DomainDbContext context) : EfCoreGenericRepository<LoggedWorkout, LoggedWorkoutId>(context), ILoggedWorkoutRepository
{
    public async Task<Optional<LoggedWorkout>> ByClientId(UserId userId, Guid clientId, CancellationToken ct = default)
    {
        var workout = await Context.LoggedWorkouts
            .FirstOrDefaultAsync(lw => lw.UserId == userId && lw.ClientId == clientId, ct);
        return Optional.Of(workout);
    }

    public async Task<Optional<LoggedWorkout>> ByExternalId(UserId userId, string externalId, CancellationToken ct = default)
    {
        var workout = await Context.LoggedWorkouts
            .FirstOrDefaultAsync(lw => lw.UserId == userId && lw.ExternalId == externalId, ct);
        return Optional.Of(workout);
    }

    public async Task<IReadOnlyList<LoggedWorkout>> WithoutTrack(UserId userId, string source, int take, CancellationToken ct = default)
    {
        var prefix = source + ":";
        return await Context.LoggedWorkouts
            .Where(lw => lw.UserId == userId
                         && ((lw.ExternalId != null && lw.ExternalId.StartsWith(prefix)) || lw.Activity!.Source == source)
                         && lw.Activity!.TrackChecked != true
                         && !lw.LoggedExercises.Any(e => e.GpxData != null))
            .OrderByDescending(lw => lw.LoggedAt)
            .Take(take)
            .ToListAsync(ct);
    }

    public async Task<IReadOnlyList<LoggedWorkout>> ByIds(UserId userId, IReadOnlyCollection<LoggedWorkoutId> ids, CancellationToken ct = default) =>
        await Context.LoggedWorkouts.Where(lw => lw.UserId == userId && ids.Contains(lw.Id)).ToListAsync(ct);

    public async Task<IReadOnlySet<string>> GetExistingExternalIds(UserId userId, IEnumerable<string> externalIds, CancellationToken ct = default)
    {
        var ids = externalIds.ToList();
        var existing = await Context.LoggedWorkouts
            .Where(lw => lw.UserId == userId && lw.ExternalId != null && ids.Contains(lw.ExternalId))
            .Select(lw => lw.ExternalId!)
            .ToListAsync(ct);
        return existing.ToHashSet();
    }

    public Task<int> CountBetween(UserId userId, WorkoutKinds kinds, DateTime from, DateTime to, CancellationToken ct = default) =>
        Of(kinds).CountAsync(lw => lw.UserId == userId && lw.LoggedAt >= from && lw.LoggedAt < to, ct);

    public async Task<IReadOnlyList<LoggedWorkoutBrief>> LoggedBetween(UserId userId, WorkoutKinds kinds, DateTime from, DateTime to, CancellationToken ct = default) =>
        await Of(kinds).AsNoTracking()
            .Where(lw => lw.UserId == userId && lw.LoggedAt >= from && lw.LoggedAt < to)
            .OrderBy(lw => lw.LoggedAt)
            .Select(lw => new LoggedWorkoutBrief(lw.Id.Value, lw.Name, lw.LoggedAt))
            .ToListAsync(ct);

    public async Task<IReadOnlyList<ExternalLogBrief>> WithExternalId(UserId userId, WorkoutKinds kinds, CancellationToken ct = default) =>
        await Of(kinds).AsNoTracking()
            .Where(lw => lw.UserId == userId && lw.ExternalId != null)
            .Select(lw => new ExternalLogBrief(lw.Id.Value, lw.ExternalId!, lw.LoggedAt, (int?)lw.Activity!.ElapsedSeconds))
            .ToListAsync(ct);

    private IQueryable<LoggedWorkout> Of(WorkoutKinds kinds) =>
        kinds.Only() is { } kind ? Context.LoggedWorkouts.Where(lw => lw.Kind == kind) : Context.LoggedWorkouts;
}

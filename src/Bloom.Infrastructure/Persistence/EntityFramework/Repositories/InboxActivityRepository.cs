using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class InboxActivityRepository(DomainDbContext context)
    : EfCoreGenericRepository<InboxActivity, InboxActivityId>(context), IInboxActivityRepository
{
    public async Task<IReadOnlyList<InboxActivity>> Pending(UserId userId, CancellationToken ct = default) =>
        await Context.InboxActivities.Where(a => a.UserId == userId && a.Status == InboxStatus.Pending).OrderByDescending(a => a.StartedAt).ToListAsync(ct);

    public Task<int> CountPending(UserId userId, CancellationToken ct = default) =>
        Context.InboxActivities.CountAsync(a => a.UserId == userId && a.Status == InboxStatus.Pending, ct);

    public async Task<IReadOnlySet<string>> KnownIds(UserId userId, string source, IEnumerable<string> activityIds, CancellationToken ct = default)
    {
        var ids = activityIds.ToList();
        return (await Context.InboxActivities.Where(a => a.UserId == userId && a.Source == source && ids.Contains(a.ActivityId))
            .Select(a => a.ActivityId).ToListAsync(ct)).ToHashSet();
    }

    public Task<InboxActivity?> ByIdFor(UserId userId, InboxActivityId id, CancellationToken ct = default) =>
        Context.InboxActivities.FirstOrDefaultAsync(a => a.UserId == userId && a.Id == id, ct);

    public async Task<IReadOnlyList<InboxActivity>> OwedTracks(UserId userId, string source, int limit, CancellationToken ct = default) =>
        await Context.InboxActivities.Where(a => a.UserId == userId && a.Source == source && a.TrackPending && a.LoggedWorkoutId != null)
            .OrderByDescending(a => a.StartedAt).Take(limit).ToListAsync(ct);

    public async Task<IReadOnlyList<InboxActivity>> Accepted(UserId userId, CancellationToken ct = default) =>
        await Context.InboxActivities.AsNoTracking().Where(a => a.UserId == userId && a.Status == InboxStatus.Accepted && a.LoggedWorkoutId != null)
            .OrderByDescending(a => a.StartedAt).ToListAsync(ct);

    public async Task<IReadOnlyList<InboxActivity>> BySource(UserId userId, string source, CancellationToken ct = default) =>
        await Context.InboxActivities.Where(a => a.UserId == userId && a.Source == source).ToListAsync(ct);
}

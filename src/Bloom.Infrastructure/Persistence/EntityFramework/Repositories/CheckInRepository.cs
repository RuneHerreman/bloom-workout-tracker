using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class CheckInRepository(DomainDbContext context)
    : EfCoreGenericRepository<CheckIn, CheckInId>(context), ICheckInRepository
{
    public Task<CheckIn?> ForWeek(UserId userId, DateOnly weekStart, CancellationToken ct = default) =>
        Context.CheckIns.FirstOrDefaultAsync(c => c.UserId == userId && c.WeekStart == weekStart, ct);

    public Task<CheckIn?> LastBefore(UserId userId, DateOnly weekStart, CancellationToken ct = default) =>
        Context.CheckIns.Where(c => c.UserId == userId && c.WeekStart < weekStart)
            .OrderByDescending(c => c.WeekStart)
            .FirstOrDefaultAsync(ct);

    public Task<CheckIn?> LatestPending(UserId userId, CancellationToken ct = default) =>
        Context.CheckIns.Where(c => c.UserId == userId && c.Status == CheckInStatus.Pending)
            .OrderByDescending(c => c.WeekStart)
            .FirstOrDefaultAsync(ct);

    public async Task<IReadOnlySet<UserId>> UsersWithCheckIn(
        IReadOnlyCollection<UserId> userIds, DateOnly weekStart, CancellationToken ct = default)
    {
        var ids = userIds.ToList();
        var found = await Context.CheckIns.Where(c => ids.Contains(c.UserId) && c.WeekStart == weekStart)
            .Select(c => c.UserId).ToListAsync(ct);
        return found.ToHashSet();
    }
}

using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class ExpenditureHistoryRepository(DomainDbContext context)
    : EfCoreGenericRepository<ExpenditureHistory, ExpenditureHistoryId>(context), IExpenditureHistoryRepository
{
    public Task<ExpenditureHistory?> ForUser(UserId userId, CancellationToken ct = default) =>
        Context.ExpenditureHistories.FirstOrDefaultAsync(h => h.UserId == userId, ct);

    public async Task<IReadOnlyList<UserId>> NeedingCalculation(
        IReadOnlyCollection<UserId> users, DateTime calculatedBefore, int limit, CancellationToken ct = default)
    {
        var ids = users.ToList();
        var due = await Context.ExpenditureHistories
            .Where(h => ids.Contains(h.UserId) && (h.IsStale || h.CalculatedAt == null || h.CalculatedAt < calculatedBefore))
            .Select(h => h.UserId)
            .Take(limit)
            .ToListAsync(ct);
        if (due.Count < limit)
        {
            due.AddRange(await Context.FoodDays
                .Where(d => ids.Contains(d.UserId) && !Context.ExpenditureHistories.Any(h => h.UserId == d.UserId))
                .Select(d => d.UserId)
                .Distinct()
                .Take(limit - due.Count)
                .ToListAsync(ct));
        }
        return due;
    }
}

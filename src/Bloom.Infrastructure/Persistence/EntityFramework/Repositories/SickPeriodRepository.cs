using Bloom.Domain.SickDays;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class SickPeriodRepository(DomainDbContext context)
    : EfCoreGenericRepository<SickPeriod, SickPeriodId>(context), ISickPeriodRepository
{
    public async Task<IReadOnlyList<SickPeriod>> ForUser(UserId userId, CancellationToken ct = default) =>
        await Context.SickPeriods.Where(p => p.UserId == userId).OrderByDescending(p => p.StartDate).ToListAsync(ct);
}

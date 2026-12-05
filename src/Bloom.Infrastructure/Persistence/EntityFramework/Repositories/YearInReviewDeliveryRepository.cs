using Bloom.Domain.Reviews;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class YearInReviewDeliveryRepository(DomainDbContext context)
    : EfCoreGenericRepository<YearInReviewDelivery, YearInReviewDeliveryId>(context), IYearInReviewDeliveryRepository
{
    public async Task<IReadOnlySet<UserId>> SentTo(int year, CancellationToken ct = default) =>
        (await Context.YearInReviewDeliveries.AsNoTracking()
            .Where(d => d.Year == year)
            .Select(d => d.UserId)
            .ToListAsync(ct)).ToHashSet();
}

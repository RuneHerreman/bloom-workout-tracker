using Bloom.Domain.Reviews;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class RecapDeliveryRepository(DomainDbContext context)
    : EfCoreGenericRepository<RecapDelivery, RecapDeliveryId>(context), IRecapDeliveryRepository
{
    public async Task<IReadOnlySet<UserId>> SentTo(RecapKind kind, DateOnly periodStart, CancellationToken ct = default) =>
        (await Context.RecapDeliveries.AsNoTracking()
            .Where(d => d.Kind == kind && d.PeriodStart == periodStart)
            .Select(d => d.UserId)
            .ToListAsync(ct)).ToHashSet();
}

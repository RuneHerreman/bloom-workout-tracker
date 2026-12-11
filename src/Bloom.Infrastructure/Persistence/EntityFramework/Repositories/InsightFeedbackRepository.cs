using Bloom.Domain.Insights;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class InsightFeedbackRepository(DomainDbContext context)
    : EfCoreGenericRepository<InsightFeedback, InsightFeedbackId>(context), IInsightFeedbackRepository
{
    public async Task<IReadOnlyList<InsightFeedback>> ForUser(UserId userId, CancellationToken ct = default) =>
        await Context.Set<InsightFeedback>().Where(f => f.UserId == userId).ToListAsync(ct);
}

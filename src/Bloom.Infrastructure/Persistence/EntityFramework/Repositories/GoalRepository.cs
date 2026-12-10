using Bloom.Domain.Goals;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class GoalRepository(DomainDbContext context) : EfCoreGenericRepository<Goal, GoalId>(context), IGoalRepository
{
    public async Task<IReadOnlyList<Goal>> ForUser(UserId userId, CancellationToken ct = default) =>
        await Context.Set<Goal>().Where(g => g.UserId == userId).OrderBy(g => g.CreatedAt).ToListAsync(ct);
}

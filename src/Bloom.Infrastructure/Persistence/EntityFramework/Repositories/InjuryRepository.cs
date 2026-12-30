using Bloom.Domain.Injuries;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class InjuryRepository(DomainDbContext context)
    : EfCoreGenericRepository<Injury, InjuryId>(context), IInjuryRepository
{
    public async Task<IReadOnlyList<Injury>> ForUser(UserId userId, CancellationToken ct = default) =>
        await Context.Injuries.Where(i => i.UserId == userId).OrderByDescending(i => i.StartDate).ThenByDescending(i => i.Id).ToListAsync(ct);
}

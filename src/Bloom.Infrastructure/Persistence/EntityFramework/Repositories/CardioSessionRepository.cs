using Bloom.Domain.CardioSessions;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class CardioSessionRepository(DomainDbContext context)
    : EfCoreGenericRepository<CardioSession, CardioSessionId>(context), ICardioSessionRepository
{
    public async Task<IReadOnlyList<CardioSession>> ForUser(UserId userId, CancellationToken ct = default) =>
        await Context.CardioSessions
            .Where(s => s.UserId == userId)
            .OrderByDescending(s => s.Date != null).ThenByDescending(s => s.Date)
            .ToListAsync(ct);
}

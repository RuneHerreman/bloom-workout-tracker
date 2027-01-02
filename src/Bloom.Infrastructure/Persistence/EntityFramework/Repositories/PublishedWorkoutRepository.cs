using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class PublishedWorkoutRepository(DomainDbContext context)
    : EfCoreGenericRepository<PublishedWorkout, PublishedWorkoutId>(context), IPublishedWorkoutRepository
{
    public async Task<IReadOnlyList<PublishedWorkout>> OfUser(UserId userId, string source, CancellationToken ct = default) =>
        await Context.PublishedWorkouts.Where(p => p.UserId == userId && p.Source == source).ToListAsync(ct);
}

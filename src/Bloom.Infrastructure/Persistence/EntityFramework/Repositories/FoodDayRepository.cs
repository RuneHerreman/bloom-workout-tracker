using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class FoodDayRepository(DomainDbContext context)
    : EfCoreGenericRepository<FoodDay, FoodDayId>(context), IFoodDayRepository
{
    public Task<FoodDay?> OnDate(UserId userId, DateOnly date, CancellationToken ct = default) =>
        Context.FoodDays.FirstOrDefaultAsync(d => d.UserId == userId && d.Date == date, ct);

    public async Task<IReadOnlyList<FoodDay>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        await Context.FoodDays.Where(d => d.UserId == userId && d.Date >= from && d.Date <= to).OrderBy(d => d.Date).ToListAsync(ct);
}

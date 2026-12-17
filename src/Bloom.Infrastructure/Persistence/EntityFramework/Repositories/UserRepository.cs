using Aornis;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class UserRepository(DomainDbContext context) : EfCoreGenericRepository<User, UserId>(context), IUserRepository
{
    public Task<bool> ExistsByEmail(Email email)
    {
        return Context.Users.AnyAsync(u => u.Email == email);
    }

    public async Task<Optional<User>> ByEmail(Email email)
    {
        var user = await Context.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email == email);
        return Optional.Of(user);
    }

    public async Task<IReadOnlyList<User>> OptedInToYearInReviewEmail(CancellationToken ct = default)
    {
        // Preferences live in one JSON column, so the opt-in can't be a SQL filter. A self-hosted instance has few users.
        var users = await Context.Users.AsNoTracking().ToListAsync(ct);
        return users.Where(u => u.Preferences.YearInReviewEmail).ToList();
    }

    public async Task<IReadOnlyList<User>> OptedInToRecapEmail(CancellationToken ct = default)
    {
        var users = await Context.Users.AsNoTracking().ToListAsync(ct);
        return users.Where(u => u.Preferences.WeeklyRecapEmail || u.Preferences.MonthlyRecapEmail).ToList();
    }

    public async Task<IReadOnlyList<User>> WithCardioModuleOn(CancellationToken ct = default)
    {
        var users = await Context.Users.AsNoTracking().ToListAsync(ct);
        return users.Where(u => u.Preferences.CardioModule).ToList();
    }

    public async Task<IReadOnlyList<User>> WithWeeklyCheckInOn(CancellationToken ct = default)
    {
        var users = await Context.Users.AsNoTracking().ToListAsync(ct);
        return users.Where(u => u.Preferences is { NutritionModule: true, WeeklyCheckIn: true }).ToList();
    }

    public async Task<IReadOnlyList<User>> WithExpenditureEstimateOn(CancellationToken ct = default)
    {
        var users = await Context.Users.AsNoTracking().ToListAsync(ct);
        return users.Where(u => u.Preferences is { NutritionModule: true, ExpenditureEstimate: true }).ToList();
    }
}

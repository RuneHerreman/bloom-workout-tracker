using Bloom.Domain.Health;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class HeartRateDayRepository(DomainDbContext context)
    : EfCoreGenericRepository<HeartRateDay, HeartRateDayId>(context), IHeartRateDayRepository
{
    public async Task<IReadOnlyList<HeartRateDay>> BySourceAndDates(UserId userId, HealthDataSource source, IReadOnlyCollection<DateOnly> dates, CancellationToken ct = default) =>
        dates.Count == 0
            ? []
            : await Context.Set<HeartRateDay>().Where(d => d.UserId == userId && d.Source == source && dates.Contains(d.Date)).ToListAsync(ct);

    public async Task<IReadOnlyList<HeartRateDay>> BySource(UserId userId, HealthDataSource source, CancellationToken ct = default) =>
        await Context.Set<HeartRateDay>().Where(d => d.UserId == userId && d.Source == source).ToListAsync(ct);

    public async Task<IReadOnlyList<HeartRateDay>> OnDate(UserId userId, DateOnly date, CancellationToken ct = default) =>
        await Context.Set<HeartRateDay>().AsNoTracking().Where(d => d.UserId == userId && d.Date == date).ToListAsync(ct);

    public async Task<IReadOnlyList<HeartRateDaySummary>> Summaries(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        await Context.Set<HeartRateDay>().AsNoTracking()
            .Where(d => d.UserId == userId && d.Date >= from && d.Date <= to)
            .OrderBy(d => d.Date)
            .Select(d => new HeartRateDaySummary(d.Date, d.Source, d.SampleCount, d.AvgBpm, d.MinBpm, d.MaxBpm, d.UpdatedAt))
            .ToListAsync(ct);
}

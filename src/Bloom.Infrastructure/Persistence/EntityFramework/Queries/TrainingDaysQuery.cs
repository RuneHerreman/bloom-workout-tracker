using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

public class TrainingDaysQuery(QueryDbContext context) : ITrainingDaysQuery
{
    public async Task<IReadOnlySet<DateOnly>> Fetch(Guid userId, DateOnly from, DateOnly to, CancellationToken ct = default)
    {
        var start = from.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var end = to.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
        var times = await context.LoggedWorkouts
            .Where(l => l.UserId == userId && l.LoggedAt >= start && l.LoggedAt < end)
            .Select(l => l.LoggedAt)
            .ToListAsync(ct);
        return times.Select(DateOnly.FromDateTime).ToHashSet();
    }
}

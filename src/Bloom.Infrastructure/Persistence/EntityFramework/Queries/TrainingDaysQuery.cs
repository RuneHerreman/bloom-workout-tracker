using Bloom.Application;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Queries;

public class TrainingDaysQuery(QueryDbContext context) : ITrainingDaysQuery
{
    public async Task<IReadOnlySet<DateOnly>> Fetch(Guid userId, WorkoutKinds kinds, DateOnly from, DateOnly to, TimeZoneInfo zone, CancellationToken ct = default)
    {
        var start = LocalDays.StartUtc(from, zone);
        var end = LocalDays.StartUtc(to.AddDays(1), zone);
        var times = await context.LoggedWorkouts(kinds)
            .Where(l => l.UserId == userId && l.LoggedAt >= start && l.LoggedAt < end)
            .Select(l => l.LoggedAt)
            .ToListAsync(ct);
        return times.Select(t => LocalDays.Of(t, zone)).ToHashSet();
    }
}

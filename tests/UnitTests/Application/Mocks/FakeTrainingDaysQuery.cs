using Bloom.Application.Contracts.Ports;

namespace UnitTests.Application.Mocks;

public sealed class FakeTrainingDaysQuery(params DateOnly[] days) : ITrainingDaysQuery
{
    public HashSet<DateOnly> Days { get; } = [.. days];

    /// <summary>The clock the last call asked the days on.</summary>
    public TimeZoneInfo? LastZone { get; private set; }

    public Task<IReadOnlySet<DateOnly>> Fetch(Guid userId, DateOnly from, DateOnly to, TimeZoneInfo zone, CancellationToken ct = default)
    {
        LastZone = zone;
        return Task.FromResult<IReadOnlySet<DateOnly>>(Days.Where(d => d >= from && d <= to).ToHashSet());
    }
}

using Bloom.Application.Contracts.Ports;

namespace UnitTests.Application.Mocks;

public sealed class FakeTrainingDaysQuery(params DateOnly[] days) : ITrainingDaysQuery
{
    public HashSet<DateOnly> Days { get; } = [.. days];

    public Task<IReadOnlySet<DateOnly>> Fetch(Guid userId, DateOnly from, DateOnly to, CancellationToken ct = default) =>
        Task.FromResult<IReadOnlySet<DateOnly>>(Days.Where(d => d >= from && d <= to).ToHashSet());
}

using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Health;

public interface IDailyActivityRepository : IRepository<DailyActivity, DailyActivityId>
{
    /// <summary>The existing record for an import key, so a re-import updates it instead of duplicating it.</summary>
    Task<DailyActivity?> BySourceAndExternalId(UserId userId, HealthDataSource source, string externalId, CancellationToken ct = default);

    /// <summary>The existing records for many import keys of one source at once (bulk version of <see cref="BySourceAndExternalId"/>).</summary>
    Task<IReadOnlyList<DailyActivity>> BySourceAndExternalIds(UserId userId, HealthDataSource source, IReadOnlyCollection<string> externalIds, CancellationToken ct = default);

    /// <summary>Every record of one source, e.g. to delete what a disconnected app brought in.</summary>
    Task<IReadOnlyList<DailyActivity>> BySource(UserId userId, HealthDataSource source, CancellationToken ct = default);

    /// <summary>The user's records with a date in [from, to] (inclusive), oldest first, from every source.</summary>
    Task<IReadOnlyList<DailyActivity>> ForUser(UserId userId, DateOnly from, DateOnly to, CancellationToken ct = default);
}

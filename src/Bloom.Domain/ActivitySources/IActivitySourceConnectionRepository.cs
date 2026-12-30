using Aornis;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.ActivitySources;

public interface IActivitySourceConnectionRepository : IRepository<ActivitySourceConnection, ActivitySourceConnectionId>
{
    Task<Optional<ActivitySourceConnection>> ByUserId(UserId userId, string source, CancellationToken ct = default);
    Task<Optional<ActivitySourceConnection>> ByExternalAccount(string source, string externalAccountId, CancellationToken ct = default);
    /// <summary>The person's connections, to every source.</summary>
    Task<IReadOnlyList<ActivitySourceConnection>> OfUser(UserId userId, CancellationToken ct = default);
    Task<IReadOnlyList<ActivitySourceConnection>> All(CancellationToken ct = default);
    /// <summary>Every connection to one source, e.g. for its daily fallback sync.</summary>
    Task<IReadOnlyList<ActivitySourceConnection>> BySource(string source, CancellationToken ct = default);
}

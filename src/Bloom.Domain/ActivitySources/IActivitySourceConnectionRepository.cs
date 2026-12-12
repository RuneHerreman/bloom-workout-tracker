using Aornis;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.ActivitySources;

public interface IActivitySourceConnectionRepository : IRepository<ActivitySourceConnection, ActivitySourceConnectionId>
{
    Task<Optional<ActivitySourceConnection>> ByUserId(UserId userId, string source, CancellationToken ct = default);
    Task<Optional<ActivitySourceConnection>> ByExternalAccount(string source, string externalAccountId, CancellationToken ct = default);
    Task<IReadOnlyList<ActivitySourceConnection>> All(CancellationToken ct = default);
}

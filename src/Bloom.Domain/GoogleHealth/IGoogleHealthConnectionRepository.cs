using Aornis;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.GoogleHealth;

public interface IGoogleHealthConnectionRepository : IRepository<GoogleHealthConnection, GoogleHealthConnectionId>
{
    Task<Optional<GoogleHealthConnection>> ByUserId(UserId userId, CancellationToken ct = default);

    /// <summary>The connection a webhook notification is about.</summary>
    Task<Optional<GoogleHealthConnection>> ByHealthUserId(string healthUserId, CancellationToken ct = default);

    /// <summary>Every connection, for the daily fallback sync.</summary>
    Task<IReadOnlyList<GoogleHealthConnection>> All(CancellationToken ct = default);
}

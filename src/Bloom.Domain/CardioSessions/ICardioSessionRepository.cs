using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.CardioSessions;

public interface ICardioSessionRepository : IRepository<CardioSession, CardioSessionId>
{
    /// <summary>The user's sessions, newest date first (sessions without a date last).</summary>
    Task<IReadOnlyList<CardioSession>> ForUser(UserId userId, CancellationToken ct = default);
}

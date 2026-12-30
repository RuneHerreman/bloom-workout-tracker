using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Injuries;

public interface IInjuryRepository : IRepository<Injury, InjuryId>
{
    /// <summary>All of the user's injuries, the latest first.</summary>
    Task<IReadOnlyList<Injury>> ForUser(UserId userId, CancellationToken ct = default);
}

using Aornis;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.LoggedWorkouts;

public interface ILoggedWorkoutRepository : IRepository<LoggedWorkout, LoggedWorkoutId>
{
    Task<Optional<LoggedWorkout>> ByClientId(UserId userId, Guid clientId, CancellationToken ct = default);
    Task<Optional<LoggedWorkout>> ByExternalId(UserId userId, string externalId, CancellationToken ct = default);
    Task<IReadOnlySet<string>> GetExistingExternalIds(UserId userId, IEnumerable<string> externalIds, CancellationToken ct = default);

    /// <summary>How many workouts the user logged from <paramref name="from"/> (inclusive) to <paramref name="to"/> (exclusive).</summary>
    Task<int> CountBetween(UserId userId, DateTime from, DateTime to, CancellationToken ct = default);
}

using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.ActivitySources;

public interface IPublishedWorkoutRepository : IRepository<PublishedWorkout, PublishedWorkoutId>
{
    /// <summary>What the person has on the calendar of one app.</summary>
    Task<IReadOnlyList<PublishedWorkout>> OfUser(UserId userId, string source, CancellationToken ct = default);
}

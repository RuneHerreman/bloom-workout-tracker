using Aornis;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.LoggedWorkouts;

public interface ILoggedWorkoutRepository : IRepository<LoggedWorkout, LoggedWorkoutId>
{
    Task<Optional<LoggedWorkout>> ByClientId(UserId userId, Guid clientId, CancellationToken ct = default);
    Task<Optional<LoggedWorkout>> ByExternalId(UserId userId, string externalId, CancellationToken ct = default);
    Task<IReadOnlySet<string>> GetExistingExternalIds(UserId userId, IEnumerable<string> externalIds, CancellationToken ct = default);

    /// <summary>
    /// The user's workouts that came from <paramref name="source"/> (imported from it, or carrying its recording), have no
    /// file on any exercise and whose recording hasn't been checked for a track yet. Newest first, at most <paramref name="take"/>.
    /// </summary>
    Task<IReadOnlyList<LoggedWorkout>> WithoutTrack(UserId userId, string source, int take, CancellationToken ct = default);

    /// <summary>The user's own workouts among <paramref name="ids"/>; ids that are someone else's or don't exist are left out.</summary>
    Task<IReadOnlyList<LoggedWorkout>> ByIds(UserId userId, IReadOnlyCollection<LoggedWorkoutId> ids, CancellationToken ct = default);

    /// <summary>How many workouts the user logged from <paramref name="from"/> (inclusive) to <paramref name="to"/> (exclusive).</summary>
    Task<int> CountBetween(UserId userId, DateTime from, DateTime to, CancellationToken ct = default);

    /// <summary>The user's workouts logged from <paramref name="from"/> (inclusive) to <paramref name="to"/> (exclusive), oldest first.</summary>
    Task<IReadOnlyList<LoggedWorkoutBrief>> LoggedBetween(UserId userId, DateTime from, DateTime to, CancellationToken ct = default);
}

/// <summary>A workout in one line: enough to say "this overlaps that".</summary>
public sealed record LoggedWorkoutBrief(Guid Id, string Name, DateTime LoggedAt);

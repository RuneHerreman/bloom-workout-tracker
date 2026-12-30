using Aornis;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.LoggedWorkouts;

/// <summary>A log that came from elsewhere, without its exercises.</summary>
/// <param name="RecordedSeconds">How long its recording ran; null without one.</param>
public sealed record ExternalLogBrief(Guid Id, string ExternalId, DateTime LoggedAt, int? RecordedSeconds);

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

    /// <summary>How many logs of these <paramref name="kinds"/> the user has from <paramref name="from"/> (inclusive) to <paramref name="to"/> (exclusive).</summary>
    Task<int> CountBetween(UserId userId, WorkoutKinds kinds, DateTime from, DateTime to, CancellationToken ct = default);

    /// <summary>The user's logs of these <paramref name="kinds"/> from <paramref name="from"/> (inclusive) to <paramref name="to"/> (exclusive), oldest first.</summary>
    Task<IReadOnlyList<LoggedWorkoutBrief>> LoggedBetween(UserId userId, WorkoutKinds kinds, DateTime from, DateTime to, CancellationToken ct = default);

    /// <summary>The user's logs of these <paramref name="kinds"/> that carry an external id: what came from an app or an import.</summary>
    Task<IReadOnlyList<ExternalLogBrief>> WithExternalId(UserId userId, WorkoutKinds kinds, CancellationToken ct = default);
}

/// <summary>A workout in one line: enough to say "this overlaps that".</summary>
public sealed record LoggedWorkoutBrief(Guid Id, string Name, DateTime LoggedAt);

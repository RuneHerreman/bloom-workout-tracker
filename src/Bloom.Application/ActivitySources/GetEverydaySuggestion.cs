using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Users;

namespace Bloom.Application.ActivitySources;

public sealed record GetEverydaySuggestionInput;

/// <param name="MaxMinutes">The longest of them, rounded up to 5 minutes.</param>
/// <param name="Count">How many activities like this were made everyday by hand.</param>
public sealed record EverydaySuggestionData(string Source, string Category, int MaxMinutes, int Count);

/// <param name="Suggestion">Null when there is nothing to suggest.</param>
public sealed record GetEverydaySuggestionOutput(EverydaySuggestionData? Suggestion);

/// <summary>
/// Whether to offer "always log these as everyday" (#392), after a few activities of one source and category that the person made
/// everyday by hand (<see cref="ActivitySourceConnection.SuggestEveryday"/>). A category that ever had a rule isn't asked about, so in
/// the others every everyday log is one the person tagged: from the inbox, or later on the log itself.
/// </summary>
public class GetEverydaySuggestion(IUnitOfWork uow, ICurrentUser currentUser, IEnumerable<IActivitySource> sources, ITrainingSetsQuery setsQuery)
    : IUseCase<GetEverydaySuggestionInput, GetEverydaySuggestionOutput>
{
    private sealed record Tagged(ActivitySourceConnection Connection, string Category, int Minutes, DateTime At);

    public async Task<GetEverydaySuggestionOutput> Execute(GetEverydaySuggestionInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        var user = await uow.Repo<IUserRepository>().ById(userId);
        if (!user.HasValue || !user.Value.Preferences.EverydayActivityModule) return new GetEverydaySuggestionOutput(null);

        var connections = await uow.Repo<IActivitySourceConnectionRepository>().OfUser(userId, ct);
        if (connections.Count == 0) return new GetEverydaySuggestionOutput(null);

        // One log per external id, so each activity counts once; its kind is as it is now.
        var logs = await uow.Repo<ILoggedWorkoutRepository>().WithExternalId(userId, WorkoutKinds.Everyday, ct);
        if (logs.Count < ActivitySourceConnection.MinEverydayForSuggestion) return new GetEverydaySuggestionOutput(null);

        var best = (await TaggedByHand(userId, connections, logs, ct))
            .GroupBy(t => (t.Connection, t.Category))
            .Select(g => (Group: g, Rule: g.Key.Connection.SuggestEveryday(g.Key.Category, [.. g.Select(t => t.Minutes)])))
            .Where(s => s.Rule is not null)
            .OrderByDescending(s => s.Group.Count()).ThenByDescending(s => s.Group.Max(t => t.At))
            .FirstOrDefault();
        return new GetEverydaySuggestionOutput(best.Rule is not { } rule ? null
            : new EverydaySuggestionData(best.Group.Key.Connection.Source, rule.Category, rule.MaxMinutes, best.Group.Count()));
    }

    /// <summary>What each log was at its source. One whose category or length can't be told is left out.</summary>
    private async Task<IReadOnlyList<Tagged>> TaggedByHand(
        UserId userId, IReadOnlyList<ActivitySourceConnection> connections, IReadOnlyList<ExternalLogBrief> logs, CancellationToken ct)
    {
        var inbox = (await uow.Repo<IInboxActivityRepository>().Accepted(userId, ct))
            .ToDictionary(a => ActivityWorkoutMapper.ExternalId(a.Source, a.ActivityId));
        var tagged = new List<Tagged>();
        var direct = new List<(ActivitySourceConnection Connection, ExternalLogBrief Log)>();
        foreach (var log in logs)
        {
            var connection = connections.FirstOrDefault(c => log.ExternalId.StartsWith(ActivityWorkoutMapper.ExternalId(c.Source, string.Empty), StringComparison.Ordinal));
            if (connection is null) continue;
            if (inbox.TryGetValue(log.ExternalId, out var item)) tagged.Add(new Tagged(connection, item.Category, item.DurationMinutes, item.StartedAt));
            else direct.Add((connection, log));
        }
        if (direct.Count == 0) return tagged;

        // Logged without passing the inbox: the exercise says what it was.
        var sets = (await setsQuery.Fetch(userId.Value, WorkoutKinds.Everyday, null, ct)).ToLookup(s => s.WorkoutId);
        var names = new Dictionary<Guid, string?>();
        foreach (var (connection, log) in direct)
        {
            if (sets[log.Id].Select(s => s.ExerciseId).Distinct().ToList() is not [var exerciseId]) continue;
            if (!names.TryGetValue(exerciseId, out var name))
            {
                var exercise = await uow.Repo<IExerciseRepository>().ById(new ExerciseId(exerciseId));
                names[exerciseId] = name = exercise.HasValue ? exercise.Value.Name.Value : null;
            }
            var seconds = Math.Max(log.RecordedSeconds ?? 0, sets[log.Id].Sum(s => s.Duration?.TotalSeconds ?? 0));
            if (seconds > 0 && name is not null && sources.FirstOrDefault(s => s.Name == connection.Source)?.CategoryOf(name) is { } category)
                tagged.Add(new Tagged(connection, category, (int)seconds / 60, log.LoggedAt));
        }
        return tagged;
    }
}

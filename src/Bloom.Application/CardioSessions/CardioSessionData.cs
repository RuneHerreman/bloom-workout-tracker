using Bloom.Domain.CardioSessions;
using Bloom.Domain.CardioSessions.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.CardioSessions;

public sealed record CardioStepData(string Kind, string EndsBy, int Amount, string Target, int? TargetValue);

public sealed record CardioBlockData(int Repeats, IReadOnlyList<CardioStepData> Steps);

public sealed record CardioSessionData(Guid Id, string Name, string Sport, DateOnly? Date, IReadOnlyList<CardioBlockData> Blocks);

internal static class CardioSessionMapping
{
    public static CardioSessionData ToData(this CardioSession s) => new(
        s.Id.Value, s.Name, s.Sport.ToString(), s.Date,
        [.. s.Blocks.Select(b => new CardioBlockData(b.Repeats, [.. b.Steps.Select(x =>
            new CardioStepData(x.Kind.ToString(), x.EndsBy.ToString(), x.Amount, x.Target.ToString(), x.TargetValue))]))]);

    public static IEnumerable<CardioBlock> ToBlocks(this IEnumerable<CardioBlockData> blocks) => blocks.Select(b =>
        CardioBlock.Create(b.Repeats, b.Steps.Select(x => CardioStep.Create(
            Parse<StepKind>(x.Kind), Parse<StepEnd>(x.EndsBy), x.Amount, Parse<TargetKind>(x.Target), x.TargetValue))));

    public static T Parse<T>(string name) where T : struct, Enum =>
        Enum.TryParse<T>(name, out var value) && Enum.IsDefined(value) ? value : throw new ArgumentException($"Unknown value: {name}");

    /// <summary>The user's own session, or not found.</summary>
    public static async Task<CardioSession> Own(this ICardioSessionRepository repo, UserId userId, Guid id)
    {
        var found = await repo.ById(new CardioSessionId(id));
        return found.HasValue && found.Value.UserId == userId
            ? found.Value
            : throw new CardioSessionNotFoundException($"Cardio session not found | User: {userId.Value} - Session: {id}");
    }
}

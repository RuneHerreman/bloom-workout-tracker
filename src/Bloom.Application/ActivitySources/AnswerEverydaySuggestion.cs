using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.ActivitySources;

/// <param name="Accept">True adds the rule; false remembers the no for this source and category.</param>
public sealed record AnswerEverydaySuggestionInput(string Source, string Category, int MaxMinutes, bool Accept);

/// <summary>Answers a suggested everyday rule (<see cref="GetEverydaySuggestion"/>). Either way it isn't asked again.</summary>
public class AnswerEverydaySuggestion(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<AnswerEverydaySuggestionInput>
{
    public async Task Execute(AnswerEverydaySuggestionInput input, CancellationToken ct = default)
    {
        var rule = new EverydayRuleData(input.Category, input.MaxMinutes).ToRule();
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var connection = await repo.ByUserId(currentUser.UserId, input.Source, ct);
        if (!connection.HasValue) throw new ActivitySourceNotConnectedException($"{input.Source} is not connected");

        connection.Value.AnswerEverydaySuggestion(rule, input.Accept);
        await repo.Save(connection.Value);
        await uow.Do(ct);
    }
}

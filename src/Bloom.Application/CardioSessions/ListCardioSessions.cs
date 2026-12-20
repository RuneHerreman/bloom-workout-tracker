using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioSessions;

namespace Bloom.Application.CardioSessions;

public sealed record ListCardioSessionsInput;

public sealed record ListCardioSessionsOutput(IReadOnlyList<CardioSessionData> Sessions);

/// <summary>Your cardio sessions, newest date first.</summary>
public class ListCardioSessions(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<ListCardioSessionsInput, ListCardioSessionsOutput>
{
    public async Task<ListCardioSessionsOutput> Execute(ListCardioSessionsInput input, CancellationToken ct = default) =>
        new([.. (await uow.Repo<ICardioSessionRepository>().ForUser(currentUser.UserId, ct)).Select(s => s.ToData())]);
}

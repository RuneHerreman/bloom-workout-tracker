using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioSessions;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.CardioSessions;

public sealed record SaveCardioSessionInput(Guid Id, string Name, string Sport, DateOnly? Date, IReadOnlyList<CardioBlockData> Blocks);

public sealed record SaveCardioSessionOutput(CardioSessionData Session);

/// <summary>Adds a session under the client's id, or changes it; saving the same id again (an offline retry) never duplicates.</summary>
public class SaveCardioSession(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SaveCardioSessionInput, SaveCardioSessionOutput>
{
    public async Task<SaveCardioSessionOutput> Execute(SaveCardioSessionInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ICardioSessionRepository>();
        var sport = CardioSessionMapping.Parse<Domain.CardioSessions.ValueObjects.CardioSport>(input.Sport);
        var blocks = input.Blocks.ToBlocks().ToList();
        var existing = await repo.ById(new CardioSessionId(input.Id));
        CardioSession session;
        if (existing.HasValue)
        {
            session = existing.Value.UserId == currentUser.UserId
                ? existing.Value
                : throw new CardioSessionNotFoundException($"Cardio session not found | User: {currentUser.UserId.Value} - Session: {input.Id}");
            session.Change(input.Name, sport, input.Date, blocks);
        }
        else session = CardioSession.Create(input.Id, currentUser.UserId, input.Name, sport, input.Date, blocks);
        await repo.Save(session);
        await uow.Do(ct);
        return new SaveCardioSessionOutput(session.ToData());
    }
}

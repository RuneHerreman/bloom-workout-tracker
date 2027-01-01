using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioFueling;

namespace Bloom.Application.CardioFueling;

public sealed record DeleteRaceInput(Guid Id);

public sealed record DeleteRaceOutput(CardioFuelData Fuel);

/// <summary>Removes a race. A program aimed at it goes on without one.</summary>
public class DeleteRace(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<DeleteRaceInput, DeleteRaceOutput>
{
    public async Task<DeleteRaceOutput> Execute(DeleteRaceInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ICardioFuelRepository>();
        var found = await repo.ForUser(currentUser.UserId, ct);
        var fuel = found.HasValue ? found.Value : CardioFuel.Create(currentUser.UserId);
        var before = fuel.Races.FirstOrDefault(r => r.Id == input.Id);
        fuel.DeleteRace(input.Id);
        await repo.Save(fuel);
        if (before is not null) await uow.FollowRace(currentUser.UserId, before, null, ct);
        await uow.Do(ct);
        return new DeleteRaceOutput(fuel.ToData());
    }
}

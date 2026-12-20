using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioFueling;

namespace Bloom.Application.CardioFueling;

public sealed record SetGutLimitInput(int GramsPerHour);

public sealed record SetGutLimitOutput(CardioFuelData Fuel);

/// <summary>Sets the grams per hour your stomach takes.</summary>
public class SetGutLimit(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<SetGutLimitInput, SetGutLimitOutput>
{
    public async Task<SetGutLimitOutput> Execute(SetGutLimitInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<ICardioFuelRepository>();
        var found = await repo.ForUser(currentUser.UserId, ct);
        var fuel = found.HasValue ? found.Value : CardioFuel.Create(currentUser.UserId);
        fuel.SetLimit(input.GramsPerHour, DateTime.UtcNow);
        await repo.Save(fuel);
        await uow.Do(ct);
        return new SetGutLimitOutput(fuel.ToData());
    }
}

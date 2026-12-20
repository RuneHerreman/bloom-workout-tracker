using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioFueling;

namespace Bloom.Application.CardioFueling;

public sealed record GetCardioFuelInput;

public sealed record GetCardioFuelOutput(CardioFuelData Fuel);

/// <summary>Your races, gut limit and how fueling went (#341).</summary>
public class GetCardioFuel(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetCardioFuelInput, GetCardioFuelOutput>
{
    public async Task<GetCardioFuelOutput> Execute(GetCardioFuelInput input, CancellationToken ct = default)
    {
        var found = await uow.Repo<ICardioFuelRepository>().ForUser(currentUser.UserId, ct);
        return new GetCardioFuelOutput((found.HasValue ? found.Value : null).ToData());
    }
}

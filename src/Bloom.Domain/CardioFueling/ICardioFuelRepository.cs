using Aornis;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.CardioFueling;

public interface ICardioFuelRepository : IRepository<CardioFuel, CardioFuelId>
{
    Task<Optional<CardioFuel>> ForUser(UserId userId, CancellationToken ct = default);
}

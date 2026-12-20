using Aornis;
using Bloom.Domain.CardioFueling;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

public class CardioFuelRepository(DomainDbContext context)
    : EfCoreGenericRepository<CardioFuel, CardioFuelId>(context), ICardioFuelRepository
{
    public async Task<Optional<CardioFuel>> ForUser(UserId userId, CancellationToken ct = default) =>
        Optional.Of(await Context.CardioFuel.FirstOrDefaultAsync(f => f.UserId == userId, ct));
}

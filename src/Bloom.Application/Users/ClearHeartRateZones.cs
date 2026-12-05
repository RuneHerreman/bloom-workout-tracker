using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Users;

public sealed record ClearHeartRateZonesInput;

public sealed record ClearHeartRateZonesOutput;

/// <summary>Removes the user's zones; the time in zone stored on their activities is dropped by the background recount.</summary>
public class ClearHeartRateZones(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<ClearHeartRateZones> logger
) : IUseCase<ClearHeartRateZonesInput, ClearHeartRateZonesOutput>
{
    public async Task<ClearHeartRateZonesOutput> Execute(ClearHeartRateZonesInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IUserRepository>();
        var user = await repo.ById(currentUser.UserId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");

        user.Value.SetHeartRateZones(null);
        await repo.Save(user.Value);
        await uow.Do(ct);

        logger.LogInformation("Heart-rate zones cleared | Id: {UserId}", currentUser.UserId);
        return new ClearHeartRateZonesOutput();
    }
}

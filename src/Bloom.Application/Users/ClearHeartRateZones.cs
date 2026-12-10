using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Users;

public sealed record ClearHeartRateZonesInput;

public sealed record ClearHeartRateZonesOutput;

/// <summary>
/// Drops the user's own zones and goes back to automatic ones, worked out right away; activities are recounted in the
/// background (<see cref="Routes.RecalculateZoneTimes"/>).
/// </summary>
public class ClearHeartRateZones(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    TimeProvider time,
    ILogger<ClearHeartRateZones> logger
) : IUseCase<ClearHeartRateZonesInput, ClearHeartRateZonesOutput>
{
    public async Task<ClearHeartRateZonesOutput> Execute(ClearHeartRateZonesInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IUserRepository>();
        var user = await repo.ById(currentUser.UserId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");

        var today = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        user.Value.SetHeartRateZones((await AutomaticZones.Figures(uow, user.Value, today, ct)).Zones());
        await repo.Save(user.Value);
        await uow.Do(ct);

        logger.LogInformation("Heart-rate zones back to automatic | Id: {UserId}", currentUser.UserId);
        return new ClearHeartRateZonesOutput();
    }
}

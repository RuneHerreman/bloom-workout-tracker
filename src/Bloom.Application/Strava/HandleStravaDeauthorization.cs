using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Strava;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Strava;

public sealed record HandleStravaDeauthorizationInput(long SubscriptionId, long OwnerId);
public sealed record HandleStravaDeauthorizationOutput(bool Removed);

/// <summary>
/// The athlete revoked Bloom's access at Strava. We only drop our connection (like DisconnectStrava);
/// there is nothing to deauthorise at Strava any more.
/// </summary>
public class HandleStravaDeauthorization(
    IUnitOfWork uow,
    IStravaWebhookState webhookState,
    ILogger<HandleStravaDeauthorization> logger
) : IUseCase<HandleStravaDeauthorizationInput, HandleStravaDeauthorizationOutput>
{
    public async Task<HandleStravaDeauthorizationOutput> Execute(HandleStravaDeauthorizationInput input, CancellationToken ct = default)
    {
        if (webhookState.SubscriptionId != input.SubscriptionId)
        {
            logger.LogWarning("Ignoring Strava deauthorisation for athlete {AthleteId}: unknown subscription {SubscriptionId}", input.OwnerId, input.SubscriptionId);
            return new HandleStravaDeauthorizationOutput(false);
        }

        var repo = uow.Repo<IStravaConnectionRepository>();
        var connection = await repo.ByStravaAthleteId(input.OwnerId, ct);
        if (!connection.HasValue)
        {
            logger.LogWarning("Ignoring Strava deauthorisation: unknown athlete {AthleteId}", input.OwnerId);
            return new HandleStravaDeauthorizationOutput(false);
        }

        await repo.Remove(connection.Value);
        await uow.Do(ct);
        logger.LogInformation("Removed Strava connection for athlete {AthleteId} after deauthorisation", input.OwnerId);
        return new HandleStravaDeauthorizationOutput(true);
    }
}

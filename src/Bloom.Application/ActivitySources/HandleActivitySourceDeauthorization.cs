using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

public sealed record HandleActivitySourceDeauthorizationInput(string Source, string ExternalAccountId);
public sealed record HandleActivitySourceDeauthorizationOutput(bool Removed);

/// <summary>
/// The person revoked Bloom's access at the source. We only drop our connection (like disconnecting);
/// there is nothing left to revoke there. Imported workouts stay.
/// </summary>
public class HandleActivitySourceDeauthorization(
    IUnitOfWork uow,
    ILogger<HandleActivitySourceDeauthorization> logger
) : IUseCase<HandleActivitySourceDeauthorizationInput, HandleActivitySourceDeauthorizationOutput>
{
    public async Task<HandleActivitySourceDeauthorizationOutput> Execute(HandleActivitySourceDeauthorizationInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IActivitySourceConnectionRepository>();
        var connection = await repo.ByExternalAccount(input.Source, input.ExternalAccountId, ct);
        if (!connection.HasValue)
        {
            logger.LogWarning("Ignoring {Source} deauthorisation: unknown account {AccountId}", input.Source, input.ExternalAccountId);
            return new HandleActivitySourceDeauthorizationOutput(false);
        }

        await repo.Remove(connection.Value);
        await uow.Do(ct);
        logger.LogInformation("Removed {Source} connection for account {AccountId} after deauthorisation", input.Source, input.ExternalAccountId);
        return new HandleActivitySourceDeauthorizationOutput(true);
    }
}

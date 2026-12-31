using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

public sealed record HandleActivitySourceDeauthorizationInput(string Source, string ExternalAccountId);
public sealed record HandleActivitySourceDeauthorizationOutput(bool Removed);

/// <summary>
/// The source says the person revoked Bloom's access. That isn't signed, so it only counts when the source really refuses us.
/// Then we only drop our connection (like disconnecting); there is nothing left to revoke there. Imported workouts stay.
/// </summary>
public class HandleActivitySourceDeauthorization(
    IUnitOfWork uow,
    IEnumerable<IActivitySource> sources,
    ActivityImporter importer,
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

        if (await StillWorks(sources.Named(input.Source), connection.Value, ct))
        {
            logger.LogWarning("Ignoring {Source} deauthorisation for account {AccountId}: its access still works", input.Source, input.ExternalAccountId);
            return new HandleActivitySourceDeauthorizationOutput(false);
        }

        await repo.Remove(connection.Value);
        await uow.Do(ct);
        logger.LogInformation("Removed {Source} connection for account {AccountId} after deauthorisation", input.Source, input.ExternalAccountId);
        return new HandleActivitySourceDeauthorizationOutput(true);
    }

    /// <summary>Asks for the newest activities, as a sync does. A source that doesn't answer throws, and the connection stays.</summary>
    private async Task<bool> StillWorks(IActivitySource source, ActivitySourceConnection conn, CancellationToken ct)
    {
        try
        {
            var token = await importer.EnsureValidToken(source, conn, uow, ct);
            await foreach (var _ in source.Activities(token, DateTime.UtcNow, ct)) break;
            return true;
        }
        catch (ActivitySourceAccessRevokedException)
        {
            return false;
        }
    }
}

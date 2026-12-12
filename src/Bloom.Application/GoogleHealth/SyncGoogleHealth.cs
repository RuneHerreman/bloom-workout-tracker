using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.GoogleHealth;

public sealed record SyncGoogleHealthInput;
public sealed record SyncGoogleHealthOutput(GoogleHealthImportResult Imported);

/// <summary>Brings the signed-in person's Google Health data up to date (also what "Sync now" does).</summary>
public class SyncGoogleHealth(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    GoogleHealthImportService importService
) : IUseCase<SyncGoogleHealthInput, SyncGoogleHealthOutput>
{
    public async Task<SyncGoogleHealthOutput> Execute(SyncGoogleHealthInput input, CancellationToken ct = default)
    {
        var conn = await uow.Repo<IActivitySourceConnectionRepository>().ByUserId(currentUser.UserId, GoogleHealthSource.Name, ct);
        if (!conn.HasValue) throw new GoogleHealthConnectionNotFoundException("Google Health is not connected.");
        if (!await GoogleHealthAccess.HealthDataOn(uow, currentUser.UserId))
            throw new HealthDataOffException("Health data is turned off in Settings → Modules. Turn it on to sync Google Health.");

        return new SyncGoogleHealthOutput(await GoogleHealthSync.CatchUp(conn.Value, importService, uow, ct));
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.HealthSources;

public sealed record SyncHealthSourceInput(string Source);
public sealed record SyncHealthSourceOutput(HealthImportResult Imported);

/// <summary>Brings the signed-in person's data from a health source up to date (also what "Sync now" does).</summary>
public class SyncHealthSource(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    HealthDataImporter importService
) : IUseCase<SyncHealthSourceInput, SyncHealthSourceOutput>
{
    public async Task<SyncHealthSourceOutput> Execute(SyncHealthSourceInput input, CancellationToken ct = default)
    {
        var conn = await uow.Repo<IActivitySourceConnectionRepository>().ByUserId(currentUser.UserId, input.Source, ct);
        if (!conn.HasValue) throw new HealthSourceNotConnectedException("That app is not connected.");
        if (!await HealthAccess.HealthDataOn(uow, currentUser.UserId))
            throw new HealthDataOffException("Health data is turned off in Settings → Modules. Turn it on to sync.");

        return new SyncHealthSourceOutput(await HealthSync.CatchUp(conn.Value, importService, uow, ct));
    }
}

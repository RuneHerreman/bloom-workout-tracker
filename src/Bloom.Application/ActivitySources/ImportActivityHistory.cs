using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

public sealed record ImportActivityHistoryInput(string Source);
public sealed record ImportActivityHistoryOutput(int Imported);

/// <summary>Imports every activity the source has that isn't in Bloom yet (asked for by the person, so no module check).</summary>
public class ImportActivityHistory(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    IEnumerable<IActivitySource> sources,
    ActivityImporter importer,
    ILogger<ImportActivityHistory> logger
) : IUseCase<ImportActivityHistoryInput, ImportActivityHistoryOutput>
{
    public async Task<ImportActivityHistoryOutput> Execute(ImportActivityHistoryInput input, CancellationToken ct = default)
    {
        var source = sources.Named(input.Source);
        var connection = await uow.Repo<IActivitySourceConnectionRepository>().ByUserId(currentUser.UserId, input.Source, ct);
        if (!connection.HasValue)
            throw new ActivitySourceNotConnectedException($"{input.Source} is not connected");

        var token = await importer.EnsureValidToken(source, connection.Value, uow, ct);
        logger.LogInformation("Importing all {Source} activities for user {UserId}", source.Name, currentUser.UserId);
        var (imported, _) = await importer.Import(source, token, since: null, currentUser.UserId, uow, ct, connection.Value);
        logger.LogInformation("{Source} history import complete: {Count} activities imported", source.Name, imported);
        return new ImportActivityHistoryOutput(imported);
    }
}

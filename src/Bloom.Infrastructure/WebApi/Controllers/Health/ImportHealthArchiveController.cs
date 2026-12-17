using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

public sealed record ImportHealthArchiveRequest(
    [FromQuery] string? TimeZone,
    HttpRequest Http,
    [FromServices] IUseCase<ImportHealthArchiveInput, ImportHealthArchiveOutput> UseCase
);

public static class ImportHealthArchiveController
{
    /// <summary>An Apple Health export of many years stays well under this.</summary>
    public const long MaxBytes = 1024L * 1024 * 1024;

    public static async Task<Ok<ImportHealthArchiveOutput>> Invoke([AsParameters] ImportHealthArchiveRequest request, CancellationToken ct)
    {
        // A zip is read from its end, so it goes to disk first; the file disappears when closed.
        await using var file = new FileStream(Path.Combine(Path.GetTempPath(), $"bloom-import-{Guid.NewGuid():N}.zip"),
            FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None, 81920, FileOptions.Asynchronous | FileOptions.DeleteOnClose);
        await request.Http.Body.CopyToAsync(file, ct);
        return TypedResults.Ok(await request.UseCase.Execute(new ImportHealthArchiveInput(file, request.TimeZone), ct));
    }
}

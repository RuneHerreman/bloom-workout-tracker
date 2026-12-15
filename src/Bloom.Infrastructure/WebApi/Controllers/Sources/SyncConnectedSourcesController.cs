using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Sources;

public sealed record SyncConnectedSourcesRequest(
    [FromServices] IUseCase<SyncConnectedSourcesInput, SyncConnectedSourcesOutput> UseCase
);

public sealed record SourceToReconnectResponse(string Source, string Message);

public sealed record SyncConnectedSourcesResponse(int Activities, int HealthRecords, IReadOnlyList<SourceToReconnectResponse> Reconnect);

public static class SyncConnectedSourcesController
{
    public static async Task<Ok<SyncConnectedSourcesResponse>> Invoke(
        [AsParameters] SyncConnectedSourcesRequest request,
        CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new SyncConnectedSourcesInput(), ct);
        return TypedResults.Ok(new SyncConnectedSourcesResponse(output.Activities, output.HealthRecords,
            [.. output.Reconnect.Select(r => new SourceToReconnectResponse(r.Source, r.Message))]));
    }
}

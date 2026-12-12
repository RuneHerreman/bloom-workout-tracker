using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Infrastructure.GoogleHealth;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;

/// <param name="DeleteData">Also delete the steps, sleep and heart data that came from Google Health.</param>
public sealed record DisconnectGoogleHealthRequest(
    [FromQuery] bool? DeleteData,
    [FromServices] IUseCase<DisconnectHealthSourceInput, DisconnectHealthSourceOutput> UseCase
);

public sealed record DisconnectGoogleHealthResponse(int DeletedRecords);

public static class DisconnectGoogleHealthController
{
    public static async Task<Ok<DisconnectGoogleHealthResponse>> Invoke([AsParameters] DisconnectGoogleHealthRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new DisconnectHealthSourceInput(GoogleHealthApiClient.SourceName, request.DeleteData ?? false), ct);
        return TypedResults.Ok(new DisconnectGoogleHealthResponse(output.DeletedRecords));
    }
}

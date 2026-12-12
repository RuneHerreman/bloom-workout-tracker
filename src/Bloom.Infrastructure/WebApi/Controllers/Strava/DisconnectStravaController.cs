using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Strava;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Strava;

public sealed record DisconnectStravaRequest(
    [FromServices] IUseCase<DisconnectActivitySourceInput> UseCase
);

public static class DisconnectStravaController
{
    public static async Task<NoContent> Invoke(
        [AsParameters] DisconnectStravaRequest request,
        CancellationToken ct)
    {
        await request.UseCase.Execute(new DisconnectActivitySourceInput(StravaActivitySource.SourceName), ct);
        return TypedResults.NoContent();
    }
}

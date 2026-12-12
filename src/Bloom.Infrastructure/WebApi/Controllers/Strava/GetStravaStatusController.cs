using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Strava;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Strava;

public sealed record GetStravaStatusRequest(
    [FromServices] IUseCase<GetActivitySourceStatusInput, GetActivitySourceStatusOutput> UseCase
);

public sealed record GetStravaStatusResponse(bool Connected, string? AthleteName, DateTime? ConnectedAt);

public static class GetStravaStatusController
{
    public static async Task<Ok<GetStravaStatusResponse>> Invoke(
        [AsParameters] GetStravaStatusRequest request,
        CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new GetActivitySourceStatusInput(StravaActivitySource.SourceName), ct);
        return TypedResults.Ok(new GetStravaStatusResponse(output.Connected, output.AccountName, output.ConnectedAt));
    }
}

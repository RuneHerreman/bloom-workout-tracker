using Bloom.Application.Contracts.Ports;
using Bloom.Application.GoogleHealth;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;

public sealed record SyncGoogleHealthRequest([FromServices] IUseCase<SyncGoogleHealthInput, SyncGoogleHealthOutput> UseCase);

public sealed record SyncGoogleHealthResponse(int Steps, int Sleep, int Heart);

public static class SyncGoogleHealthController
{
    public static async Task<Ok<SyncGoogleHealthResponse>> Invoke([AsParameters] SyncGoogleHealthRequest request, CancellationToken ct)
    {
        var r = (await request.UseCase.Execute(new SyncGoogleHealthInput(), ct)).Imported;
        return TypedResults.Ok(new SyncGoogleHealthResponse(r.Steps, r.Sleep, r.Heart));
    }
}

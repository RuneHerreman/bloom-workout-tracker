using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Infrastructure.GoogleHealth;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;

public sealed record SyncGoogleHealthRequest([FromServices] IUseCase<SyncHealthSourceInput, SyncHealthSourceOutput> UseCase);

/// <param name="Body">Days of the body log (weight, body fat) created or updated.</param>
/// <param name="Exercise">New workouts: logged by a rule or waiting in the inbox.</param>
public sealed record SyncGoogleHealthResponse(int Steps, int Sleep, int Heart, int Body = 0, int Exercise = 0);

public static class SyncGoogleHealthController
{
    public static async Task<Ok<SyncGoogleHealthResponse>> Invoke([AsParameters] SyncGoogleHealthRequest request, CancellationToken ct)
    {
        var r = (await request.UseCase.Execute(new SyncHealthSourceInput(GoogleHealthApiClient.SourceName), ct)).Imported;
        return TypedResults.Ok(new SyncGoogleHealthResponse(r.Steps, r.Sleep, r.Heart, r.Body, r.Exercise));
    }
}

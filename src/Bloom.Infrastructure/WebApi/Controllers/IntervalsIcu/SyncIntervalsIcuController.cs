using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.IntervalsIcu;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.IntervalsIcu;

public sealed record SyncIntervalsIcuRequest(
    [FromServices] IUseCase<SyncActivitiesInput, SyncActivitiesOutput> UseCase
);

/// <param name="Imported">New activities: logged by a rule or waiting in the inbox.</param>
public sealed record SyncIntervalsIcuResponse(int Imported);

public static class SyncIntervalsIcuController
{
    public static async Task<Ok<SyncIntervalsIcuResponse>> Invoke(
        [AsParameters] SyncIntervalsIcuRequest request,
        CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new SyncActivitiesInput(IntervalsIcuActivitySource.SourceName, Now: true), ct);
        return TypedResults.Ok(new SyncIntervalsIcuResponse(output.Imported));
    }
}

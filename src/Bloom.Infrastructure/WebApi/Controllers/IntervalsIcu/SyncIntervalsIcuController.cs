using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Infrastructure.IntervalsIcu;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.IntervalsIcu;

public sealed record SyncIntervalsIcuRequest(
    [FromServices] IUseCase<SyncActivitiesInput, SyncActivitiesOutput> UseCase,
    [FromServices] IUseCase<PublishPlannedWorkoutsInput, PublishPlannedWorkoutsOutput> Publish
);

/// <param name="Imported">New activities: logged by a rule or waiting in the inbox.</param>
/// <param name="PublishProblem">Why the planned rides couldn't be sent; null when they were.</param>
public sealed record SyncIntervalsIcuResponse(int Imported, PublishProblem? PublishProblem);

public static class SyncIntervalsIcuController
{
    public static async Task<Ok<SyncIntervalsIcuResponse>> Invoke(
        [AsParameters] SyncIntervalsIcuRequest request,
        CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new SyncActivitiesInput(IntervalsIcuActivitySource.SourceName, Now: true), ct);
        var sent = await request.Publish.Execute(new PublishPlannedWorkoutsInput(IntervalsIcuActivitySource.SourceName), ct);
        return TypedResults.Ok(new SyncIntervalsIcuResponse(output.Imported, sent.Problem));
    }
}

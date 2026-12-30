using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.IntervalsIcu;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.IntervalsIcu;

public sealed record DisconnectIntervalsIcuRequest(
    [FromServices] IUseCase<DisconnectActivitySourceInput> UseCase
);

public static class DisconnectIntervalsIcuController
{
    public static async Task<NoContent> Invoke(
        [AsParameters] DisconnectIntervalsIcuRequest request,
        CancellationToken ct)
    {
        await request.UseCase.Execute(new DisconnectActivitySourceInput(IntervalsIcuActivitySource.SourceName), ct);
        return TypedResults.NoContent();
    }
}

using System.ComponentModel.DataAnnotations;
using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.IntervalsIcu;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.WebApi.Controllers.IntervalsIcu;

/// <param name="ApiKey">The person's own key, from Developer Settings at intervals.icu. Stored encrypted and never returned.</param>
public sealed record ConnectIntervalsIcuWithKeyBody([property: Required, MaxLength(200)] string ApiKey);

public sealed record ConnectIntervalsIcuWithKeyRequest(
    [FromBody] ConnectIntervalsIcuWithKeyBody Body,
    [FromServices] IUseCase<ConnectActivitySourceWithKeyInput, ConnectActivitySourceWithKeyOutput> UseCase,
    [FromServices] IOptions<IntervalsIcuOptions> Options
);

public static class ConnectIntervalsIcuWithKeyController
{
    public static async Task<Results<NoContent, NotFound>> Invoke([AsParameters] ConnectIntervalsIcuWithKeyRequest request, CancellationToken ct)
    {
        if (!request.Options.Value.ApiKeysEnabled) return TypedResults.NotFound();
        await request.UseCase.Execute(new ConnectActivitySourceWithKeyInput(IntervalsIcuActivitySource.SourceName, request.Body.ApiKey), ct);
        return TypedResults.NoContent();
    }
}

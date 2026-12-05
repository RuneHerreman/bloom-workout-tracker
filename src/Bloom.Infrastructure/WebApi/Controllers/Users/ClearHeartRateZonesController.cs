using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record ClearHeartRateZonesRequest(
    [FromServices] IUseCase<ClearHeartRateZonesInput, ClearHeartRateZonesOutput> UseCase
);

public static class ClearHeartRateZonesController
{
    public static async Task<NoContent> Invoke([AsParameters] ClearHeartRateZonesRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new ClearHeartRateZonesInput(), ct);
        return TypedResults.NoContent();
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record GetHeartRateZonesRequest(
    [FromServices] IUseCase<GetHeartRateZonesInput, GetHeartRateZonesOutput> UseCase
);

public static class GetHeartRateZonesController
{
    public static async Task<Ok<GetHeartRateZonesOutput>> Invoke([AsParameters] GetHeartRateZonesRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetHeartRateZonesInput(), ct));
}

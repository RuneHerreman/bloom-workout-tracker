using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record GetWaterDayRequest(
    [FromRoute] DateOnly Date,
    [FromServices] IUseCase<GetWaterDayInput, GetWaterDayOutput> UseCase
);

public static class GetWaterDayController
{
    public static async Task<Ok<GetWaterDayOutput>> Invoke([AsParameters] GetWaterDayRequest request, CancellationToken ct)
    {
        return TypedResults.Ok(await request.UseCase.Execute(new GetWaterDayInput(request.Date), ct));
    }
}

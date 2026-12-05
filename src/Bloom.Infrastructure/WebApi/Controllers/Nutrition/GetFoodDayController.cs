using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record GetFoodDayRequest(
    [FromRoute] DateOnly Date,
    [FromServices] IUseCase<GetFoodDayInput, GetFoodDayOutput> UseCase
);

public static class GetFoodDayController
{
    public static async Task<Ok<FoodDayData>> Invoke([AsParameters] GetFoodDayRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new GetFoodDayInput(request.Date), ct);
        return TypedResults.Ok(output.Day);
    }
}

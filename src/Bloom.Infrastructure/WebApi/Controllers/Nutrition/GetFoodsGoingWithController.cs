using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Foods">The ids of the foods on the plate (repeat the parameter).</param>
/// <param name="Today">The client's date (yyyy-MM-dd); the 90 days up to it count.</param>
public sealed record GetFoodsGoingWithRequest(
    [FromQuery] Guid[] Foods,
    [FromQuery] DateOnly Today,
    [FromServices] IUseCase<GetFoodsGoingWithInput, GetFoodsGoingWithOutput> UseCase
);

public static class GetFoodsGoingWithController
{
    public static async Task<Ok<GetFoodsGoingWithOutput>> Invoke([AsParameters] GetFoodsGoingWithRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetFoodsGoingWithInput(request.Foods, request.Today), ct));
}

using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="At">The client's time with its offset (ISO 8601), so hours stay local to the browser.</param>
public sealed record GetUsualMealsRequest(
    [FromQuery] DateTimeOffset At,
    [FromServices] IUseCase<GetUsualMealsInput, GetUsualMealsOutput> UseCase
);

public static class GetUsualMealsController
{
    public static async Task<Ok<GetUsualMealsOutput>> Invoke([AsParameters] GetUsualMealsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetUsualMealsInput(request.At, QuickAdds: true), ct));
}

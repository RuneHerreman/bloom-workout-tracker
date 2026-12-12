using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Date">The client's date (yyyy-MM-dd).</param>
/// <param name="At">The client's time with its offset (ISO 8601), so hours stay local to the browser.</param>
public sealed record GetNextMealRequest(
    [FromQuery] DateOnly Date,
    [FromQuery] DateTimeOffset At,
    [FromServices] IUseCase<GetNextMealInput, GetNextMealOutput> UseCase
);

public static class GetNextMealController
{
    public static async Task<Ok<GetNextMealOutput>> Invoke([AsParameters] GetNextMealRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetNextMealInput(request.Date, request.At), ct));
}

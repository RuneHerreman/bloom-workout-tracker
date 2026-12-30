using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Date">The client's date (yyyy-MM-dd).</param>
/// <param name="At">The client's time with its offset (ISO 8601), so hours stay local to the browser.</param>
public sealed record SuggestNextMealRequest(
    [FromQuery] DateOnly Date,
    [FromQuery] DateTimeOffset At,
    [FromServices] IUseCase<SuggestNextMealInput, SuggestNextMealOutput> UseCase
);

public static class SuggestNextMealController
{
    public static async Task<Ok<SuggestNextMealOutput>> Invoke([AsParameters] SuggestNextMealRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new SuggestNextMealInput(request.Date, request.At, QuickAdds: true), ct));
}

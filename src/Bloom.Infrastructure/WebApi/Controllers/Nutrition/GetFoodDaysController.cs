using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record GetFoodDaysRequest(
    [FromQuery] DateOnly From,
    [FromServices] IUseCase<GetFoodDaysInput, GetFoodDaysOutput> UseCase,
    [property: Range(1, GetFoodDays.MaxDays)][FromQuery] int Days = 7
);

public static class GetFoodDaysController
{
    public static async Task<Ok<IReadOnlyList<FoodDaySummaryData>>> Invoke([AsParameters] GetFoodDaysRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new GetFoodDaysInput(request.From, request.Days), ct);
        return TypedResults.Ok(output.Days);
    }
}

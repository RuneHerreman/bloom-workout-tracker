using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record ListFoodsRequest(
    [FromQuery][property: MaxLength(120)] string? Search,
    [FromServices] IUseCase<ListFoodsInput, ListFoodsOutput> UseCase
);

public static class ListFoodsController
{
    public static async Task<Ok<IReadOnlyList<FoodData>>> Invoke([AsParameters] ListFoodsRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new ListFoodsInput(request.Search), ct);
        return TypedResults.Ok(output.Foods);
    }
}

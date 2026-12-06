using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Today">The client's date (yyyy-MM-dd); the 30 days up to it count.</param>
public sealed record GetRecentFoodsRequest(
    [FromQuery] DateOnly Today,
    [FromServices] IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput> UseCase
);

public static class GetRecentFoodsController
{
    public static async Task<Ok<GetRecentFoodsOutput>> Invoke([AsParameters] GetRecentFoodsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetRecentFoodsInput(request.Today), ct));
}

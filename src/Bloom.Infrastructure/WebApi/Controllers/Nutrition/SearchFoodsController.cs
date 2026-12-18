using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record SearchFoodsRequest(
    [FromQuery][property: Required, MinLength(SearchFoods.MinQueryLength), MaxLength(120)] string Q,
    HttpContext Http,
    [FromServices] IUseCase<SearchFoodsInput, SearchFoodsOutput> UseCase
);

public static class SearchFoodsController
{
    public static async Task<Ok<SearchFoodsOutput>> Invoke([AsParameters] SearchFoodsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new SearchFoodsInput(request.Q, AppLanguage.From(request.Http.Request.Headers.AcceptLanguage)), ct));
}

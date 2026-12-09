using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record ListNutrientsRequest(
    [FromServices] IUseCase<ListNutrientsInput, ListNutrientsOutput> UseCase
);

public static class ListNutrientsController
{
    public static async Task<Ok<ListNutrientsOutput>> Invoke([AsParameters] ListNutrientsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new ListNutrientsInput(), ct));
}

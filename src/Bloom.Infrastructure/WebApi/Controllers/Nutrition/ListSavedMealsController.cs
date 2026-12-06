using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record ListSavedMealsRequest(
    [FromServices] IUseCase<ListSavedMealsInput, ListSavedMealsOutput> UseCase
);

public static class ListSavedMealsController
{
    public static async Task<Ok<ListSavedMealsOutput>> Invoke([AsParameters] ListSavedMealsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new ListSavedMealsInput(), ct));
}

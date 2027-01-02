using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record GetShoppingListRequest(
    [FromQuery] DateOnly From,
    [FromQuery] DateTimeOffset At,
    [FromServices] IUseCase<GetShoppingListInput, GetShoppingListOutput> UseCase,
    [property: Range(1, GetShoppingList.MaxDays)][FromQuery] int Days = 7
);

public static class GetShoppingListController
{
    public static async Task<Ok<GetShoppingListOutput>> Invoke([AsParameters] GetShoppingListRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetShoppingListInput(request.From, request.At, request.Days), ct));
}

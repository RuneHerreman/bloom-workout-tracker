using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record DeleteFoodEntryRequest(
    [FromRoute] DateOnly Date,
    [FromRoute] Guid EntryId,
    [FromServices] IUseCase<DeleteFoodEntryInput, DeleteFoodEntryOutput> UseCase
);

public static class DeleteFoodEntryController
{
    public static async Task<Ok<FoodDayData>> Invoke([AsParameters] DeleteFoodEntryRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new DeleteFoodEntryInput(request.Date, request.EntryId), ct);
        return TypedResults.Ok(output.Day);
    }
}

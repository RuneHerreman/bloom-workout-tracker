using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record UpdateFoodRequest(
    [FromRoute] Guid FoodId,
    [FromBody] FoodBody Body,
    [FromServices] IUseCase<UpdateFoodInput, UpdateFoodOutput> UseCase
);

public static class UpdateFoodController
{
    public static async Task<Ok<FoodData>> Invoke([AsParameters] UpdateFoodRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var output = await request.UseCase.Execute(new UpdateFoodInput(request.FoodId, b.Name, b.Brand, b.Per100G, b.Servings, b.Icon, b.Barcodes, b.MoveBarcodes ?? false), ct);
        return TypedResults.Ok(output.Food);
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record DeleteFoodRequest(
    [FromRoute] Guid FoodId,
    [FromServices] IUseCase<DeleteFoodInput> UseCase
);

public static class DeleteFoodController
{
    public static async Task<NoContent> Invoke([AsParameters] DeleteFoodRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new DeleteFoodInput(request.FoodId), ct);
        return TypedResults.NoContent();
    }
}

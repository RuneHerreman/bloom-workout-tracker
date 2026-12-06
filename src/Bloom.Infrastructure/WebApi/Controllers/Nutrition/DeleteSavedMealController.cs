using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record DeleteSavedMealRequest(
    [FromRoute] Guid SavedMealId,
    [FromServices] IUseCase<DeleteSavedMealInput> UseCase
);

public static class DeleteSavedMealController
{
    public static async Task<NoContent> Invoke([AsParameters] DeleteSavedMealRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new DeleteSavedMealInput(request.SavedMealId), ct);
        return TypedResults.NoContent();
    }
}

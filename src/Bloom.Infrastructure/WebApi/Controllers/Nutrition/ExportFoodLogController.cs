using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record ExportFoodLogRequest(
    [FromQuery] DateOnly From,
    [FromQuery] DateOnly To,
    [FromServices] IUseCase<ExportFoodLogInput, ExportFoodLogOutput> UseCase
);

public static class ExportFoodLogController
{
    public static async Task<Ok<ExportFoodLogOutput>> Invoke([AsParameters] ExportFoodLogRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new ExportFoodLogInput(request.From, request.To), ct));
}

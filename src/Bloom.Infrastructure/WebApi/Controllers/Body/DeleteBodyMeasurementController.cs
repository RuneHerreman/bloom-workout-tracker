using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Body;

public sealed record DeleteBodyMeasurementRequest(
    [FromRoute] DateOnly Date,
    [FromServices] IUseCase<DeleteBodyMeasurementInput> UseCase
);

public static class DeleteBodyMeasurementController
{
    public static async Task<NoContent> Invoke([AsParameters] DeleteBodyMeasurementRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new DeleteBodyMeasurementInput(request.Date), ct);
        return TypedResults.NoContent();
    }
}

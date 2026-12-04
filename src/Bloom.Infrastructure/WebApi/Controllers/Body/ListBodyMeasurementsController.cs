using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Body;

public sealed record ListBodyMeasurementsRequest(
    [FromQuery] DateOnly? From,
    [FromQuery] DateOnly? To,
    [FromServices] IUseCase<ListBodyMeasurementsInput, ListBodyMeasurementsOutput> UseCase
);

public static class ListBodyMeasurementsController
{
    public static async Task<Ok<IReadOnlyList<BodyMeasurementData>>> Invoke([AsParameters] ListBodyMeasurementsRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new ListBodyMeasurementsInput(request.From, request.To), ct);
        return TypedResults.Ok(output.Entries);
    }
}

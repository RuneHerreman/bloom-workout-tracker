using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

/// <param name="Metric">RestingHr, Hrv, Sleep, RespiratoryRate or Steps.</param>
/// <param name="From">First date, yyyy-MM-dd (inclusive).</param>
/// <param name="To">Last date, yyyy-MM-dd (inclusive).</param>
public sealed record GetLastingChangeRequest(
    [FromQuery][property: Required, EnumDataType(typeof(LastingChangeMetric))] LastingChangeMetric? Metric,
    [FromQuery][property: Required] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromServices] IUseCase<GetLastingChangeInput, GetLastingChangeOutput> UseCase
);

public static class GetLastingChangeController
{
    public static async Task<Ok<GetLastingChangeOutput>> Invoke([AsParameters] GetLastingChangeRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetLastingChangeInput(request.Metric!.Value, request.From!.Value, request.To!.Value), ct));
}

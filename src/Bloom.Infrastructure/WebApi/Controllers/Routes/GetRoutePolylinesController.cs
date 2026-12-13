using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Routes;

/// <param name="From">First date, yyyy-MM-dd (inclusive). Omit for all of your history.</param>
/// <param name="To">Last date, yyyy-MM-dd (inclusive).</param>
/// <param name="Sport">Only routes of this exercise, e.g. "Outdoor Run" (case-insensitive). Omit for every sport.</param>
public sealed record GetRoutePolylinesRequest(
    [FromQuery] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromQuery] string? Sport,
    [FromServices] IUseCase<GetRoutePolylinesInput, GetRoutePolylinesOutput> UseCase
);

public static class GetRoutePolylinesController
{
    public static async Task<Ok<GetRoutePolylinesOutput>> Invoke([AsParameters] GetRoutePolylinesRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetRoutePolylinesInput(request.From, request.To!.Value, request.Sport), ct));
}

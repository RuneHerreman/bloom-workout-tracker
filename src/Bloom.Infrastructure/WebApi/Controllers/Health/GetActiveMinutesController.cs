using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

/// <param name="From">First date, yyyy-MM-dd (inclusive).</param>
/// <param name="To">Last date, yyyy-MM-dd (inclusive).</param>
public sealed record GetActiveMinutesRequest(
    [FromQuery][property: Required] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromServices] IUseCase<GetActiveMinutesInput, GetActiveMinutesOutput> UseCase
);

public static class GetActiveMinutesController
{
    public static async Task<Ok<GetActiveMinutesOutput>> Invoke([AsParameters] GetActiveMinutesRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetActiveMinutesInput(request.From!.Value, request.To!.Value), ct));
}

using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

/// <param name="From">First date, yyyy-MM-dd (inclusive).</param>
/// <param name="To">Last date, yyyy-MM-dd (inclusive).</param>
public sealed record GetHealthDataRequest(
    [FromQuery][property: Required] DateOnly? From,
    [FromQuery][property: Required] DateOnly? To,
    [FromServices] IUseCase<GetHealthDataInput, GetHealthDataOutput> UseCase
);

public static class GetHealthDataController
{
    public static async Task<Ok<GetHealthDataOutput>> Invoke([AsParameters] GetHealthDataRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetHealthDataInput(request.From!.Value, request.To!.Value), ct));
}

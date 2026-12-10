using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

/// <param name="Date">The client's date, yyyy-MM-dd.</param>
public sealed record GetReadinessRequest(
    [FromQuery][property: Required] DateOnly? Date,
    [FromServices] IUseCase<GetReadinessInput, GetReadinessOutput> UseCase
);

public static class GetReadinessController
{
    public static async Task<Ok<GetReadinessOutput>> Invoke([AsParameters] GetReadinessRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetReadinessInput(request.Date!.Value), ct));
}

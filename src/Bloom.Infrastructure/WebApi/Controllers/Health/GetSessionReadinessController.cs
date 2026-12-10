using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

/// <param name="Date">The client's date, yyyy-MM-dd.</param>
public sealed record GetSessionReadinessRequest(
    [FromQuery][property: Required] DateOnly? Date,
    [FromServices] IUseCase<GetSessionReadinessInput, GetSessionReadinessOutput> UseCase
);

public static class GetSessionReadinessController
{
    public static async Task<Ok<GetSessionReadinessOutput>> Invoke([AsParameters] GetSessionReadinessRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetSessionReadinessInput(request.Date!.Value), ct));
}

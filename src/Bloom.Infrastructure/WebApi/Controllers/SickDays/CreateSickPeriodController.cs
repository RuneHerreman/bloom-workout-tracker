using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.SickDays;

/// <param name="End">The last sick day; null = still going.</param>
public sealed record SickPeriodBody(DateOnly Start, DateOnly? End = null);

public sealed record CreateSickPeriodRequest(
    [FromServices] IUseCase<SaveSickPeriodInput, SaveSickPeriodOutput> UseCase,
    [FromBody] SickPeriodBody Body
);

public static class CreateSickPeriodController
{
    public static async Task<Ok<SaveSickPeriodOutput>> Invoke([AsParameters] CreateSickPeriodRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new SaveSickPeriodInput(null, request.Body.Start, request.Body.End), ct));
}

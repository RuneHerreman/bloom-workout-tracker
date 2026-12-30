using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.SickDays;

public sealed record UpdateSickPeriodRequest(
    [FromServices] IUseCase<SaveSickPeriodInput, SaveSickPeriodOutput> UseCase,
    [FromRoute] Guid Id,
    [FromBody] SickPeriodBody Body
);

public static class UpdateSickPeriodController
{
    public static async Task<Ok<SaveSickPeriodOutput>> Invoke([AsParameters] UpdateSickPeriodRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new SaveSickPeriodInput(request.Id, request.Body.Start, request.Body.End), ct));
}

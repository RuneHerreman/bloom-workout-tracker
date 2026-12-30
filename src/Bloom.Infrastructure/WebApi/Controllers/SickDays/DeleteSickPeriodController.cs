using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.SickDays;

public sealed record DeleteSickPeriodRequest(
    [FromServices] IUseCase<DeleteSickPeriodInput> UseCase,
    [FromRoute] Guid Id
);

public static class DeleteSickPeriodController
{
    public static async Task<NoContent> Invoke([AsParameters] DeleteSickPeriodRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new DeleteSickPeriodInput(request.Id), ct);
        return TypedResults.NoContent();
    }
}

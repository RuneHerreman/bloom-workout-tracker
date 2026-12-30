using Bloom.Application.Contracts.Ports;
using Bloom.Application.Injuries;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Injuries;

public sealed record DeleteInjuryRequest(
    [FromServices] IUseCase<DeleteInjuryInput> UseCase,
    [FromRoute] Guid Id
);

public static class DeleteInjuryController
{
    public static async Task<NoContent> Invoke([AsParameters] DeleteInjuryRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new DeleteInjuryInput(request.Id), ct);
        return TypedResults.NoContent();
    }
}

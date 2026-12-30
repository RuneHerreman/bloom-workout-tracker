using Bloom.Application.Contracts.Ports;
using Bloom.Application.Injuries;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Injuries;

public sealed record UpdateInjuryRequest(
    [FromServices] IUseCase<SaveInjuryInput, SaveInjuryOutput> UseCase,
    [FromRoute] Guid Id,
    [FromBody] InjuryBody Body
);

public static class UpdateInjuryController
{
    public static async Task<Ok<SaveInjuryOutput>> Invoke([AsParameters] UpdateInjuryRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(request.Body.ToInput(request.Id), ct));
}

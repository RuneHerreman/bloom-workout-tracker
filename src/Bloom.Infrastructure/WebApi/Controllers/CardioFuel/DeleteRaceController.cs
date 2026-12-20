using Bloom.Application.CardioFueling;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.CardioFuel;

public sealed record DeleteRaceRequest(
    [FromServices] IUseCase<DeleteRaceInput, DeleteRaceOutput> UseCase,
    [FromRoute] Guid Id
);

public static class DeleteRaceController
{
    public static async Task<Ok<DeleteRaceOutput>> Invoke([AsParameters] DeleteRaceRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new DeleteRaceInput(request.Id), ct));
}

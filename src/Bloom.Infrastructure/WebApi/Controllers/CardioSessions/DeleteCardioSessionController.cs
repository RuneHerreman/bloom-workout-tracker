using Bloom.Application.CardioSessions;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.CardioSessions;

public sealed record DeleteCardioSessionRequest(
    [FromServices] IUseCase<DeleteCardioSessionInput, DeleteCardioSessionOutput> UseCase,
    [FromRoute] Guid Id
);

public static class DeleteCardioSessionController
{
    public static async Task<Ok<DeleteCardioSessionOutput>> Invoke([AsParameters] DeleteCardioSessionRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new DeleteCardioSessionInput(request.Id), ct));
}

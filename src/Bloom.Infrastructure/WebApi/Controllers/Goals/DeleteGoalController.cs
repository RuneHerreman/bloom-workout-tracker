using Bloom.Application.Contracts.Ports;
using Bloom.Application.Goals;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Goals;

public sealed record DeleteGoalRequest(
    [FromRoute] Guid Id,
    [FromServices] IUseCase<DeleteGoalInput> UseCase
);

public static class DeleteGoalController
{
    public static async Task<NoContent> Invoke([AsParameters] DeleteGoalRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new DeleteGoalInput(request.Id), ct);
        return TypedResults.NoContent();
    }
}

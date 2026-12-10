using Bloom.Application.Contracts.Ports;
using Bloom.Application.Goals;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Goals;

public sealed record MarkGoalSeenRequest(
    [FromRoute] Guid Id,
    [FromServices] IUseCase<MarkGoalSeenInput> UseCase
);

public static class MarkGoalSeenController
{
    public static async Task<NoContent> Invoke([AsParameters] MarkGoalSeenRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new MarkGoalSeenInput(request.Id), ct);
        return TypedResults.NoContent();
    }
}

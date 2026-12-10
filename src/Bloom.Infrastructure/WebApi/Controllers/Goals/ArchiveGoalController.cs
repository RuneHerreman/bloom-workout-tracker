using Bloom.Application.Contracts.Ports;
using Bloom.Application.Goals;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Goals;

public sealed record ArchiveGoalRequest(
    [FromRoute] Guid Id,
    [FromServices] IUseCase<ArchiveGoalInput> UseCase
);

public static class ArchiveGoalController
{
    public static async Task<NoContent> Invoke([AsParameters] ArchiveGoalRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new ArchiveGoalInput(request.Id), ct);
        return TypedResults.NoContent();
    }
}

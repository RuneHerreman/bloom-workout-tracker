using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.ActivityInbox;

public sealed record ReopenInboxActivityRequest(
    [FromRoute] Guid Id,
    [FromServices] IUseCase<ReopenInboxActivityInput, ReopenInboxActivityOutput> UseCase
);

public static class ReopenInboxActivityController
{
    public static async Task<NoContent> Invoke([AsParameters] ReopenInboxActivityRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new ReopenInboxActivityInput(request.Id), ct);
        return TypedResults.NoContent();
    }
}

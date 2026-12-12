using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.ActivityInbox;

public sealed record DismissInboxActivityRequest(
    [FromRoute] Guid Id,
    [FromServices] IUseCase<DismissInboxActivityInput, DismissInboxActivityOutput> UseCase
);

public static class DismissInboxActivityController
{
    public static async Task<NoContent> Invoke([AsParameters] DismissInboxActivityRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new DismissInboxActivityInput(request.Id), ct);
        return TypedResults.NoContent();
    }
}

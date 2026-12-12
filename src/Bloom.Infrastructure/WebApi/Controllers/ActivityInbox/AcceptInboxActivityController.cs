using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.ActivityInbox;

public sealed record AcceptInboxActivityRequest(
    [FromRoute] Guid Id,
    [FromServices] IUseCase<AcceptInboxActivityInput, AcceptInboxActivityOutput> UseCase
);

public static class AcceptInboxActivityController
{
    public static async Task<Ok<AcceptInboxActivityOutput>> Invoke([AsParameters] AcceptInboxActivityRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new AcceptInboxActivityInput(request.Id), ct));
}

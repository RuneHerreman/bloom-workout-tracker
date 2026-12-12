using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.ActivityInbox;

/// <param name="WorkoutId">The workout the person already logged for this activity.</param>
public sealed record MergeInboxActivityBody(Guid WorkoutId);

public sealed record MergeInboxActivityRequest(
    [FromRoute] Guid Id,
    [FromBody] MergeInboxActivityBody Body,
    [FromServices] IUseCase<MergeInboxActivityInput, MergeInboxActivityOutput> UseCase
);

public static class MergeInboxActivityController
{
    public static async Task<NoContent> Invoke([AsParameters] MergeInboxActivityRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new MergeInboxActivityInput(request.Id, request.Body.WorkoutId), ct);
        return TypedResults.NoContent();
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Application.GoogleHealth;
using Bloom.Infrastructure.GoogleHealth;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;

public sealed record GetGoogleHealthStatusRequest(
    [FromServices] IUseCase<GetGoogleHealthStatusInput, GetGoogleHealthStatusOutput> UseCase,
    [FromServices] IOptions<GoogleHealthOptions> Options
);

/// <param name="Available">This Bloom instance has a Google OAuth client configured; without one there's nothing to connect.</param>
/// <param name="Webhooks">New data arrives within a minute; otherwise once a day.</param>
public sealed record GoogleHealthStatusResponse(bool Available, bool Connected, DateTime? ConnectedAt, DateTime? LastSyncedAt, bool Webhooks);

public static class GetGoogleHealthStatusController
{
    public static async Task<Ok<GoogleHealthStatusResponse>> Invoke([AsParameters] GetGoogleHealthStatusRequest request, CancellationToken ct)
    {
        var s = await request.UseCase.Execute(new GetGoogleHealthStatusInput(), ct);
        return TypedResults.Ok(new GoogleHealthStatusResponse(request.Options.Value.IsConfigured, s.Connected, s.ConnectedAt, s.LastSyncedAt, s.Webhooks));
    }
}

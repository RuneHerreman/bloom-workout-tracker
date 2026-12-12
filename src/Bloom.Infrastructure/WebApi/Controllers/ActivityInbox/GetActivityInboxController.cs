using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.ActivityInbox;

public sealed record GetActivityInboxRequest([FromServices] IUseCase<GetActivityInboxInput, GetActivityInboxOutput> UseCase);

public static class GetActivityInboxController
{
    public static async Task<Ok<GetActivityInboxOutput>> Invoke([AsParameters] GetActivityInboxRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetActivityInboxInput(), ct));
}

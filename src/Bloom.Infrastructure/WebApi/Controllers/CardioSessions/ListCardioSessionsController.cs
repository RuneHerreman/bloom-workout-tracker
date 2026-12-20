using Bloom.Application.CardioSessions;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.CardioSessions;

public sealed record ListCardioSessionsRequest(
    [FromServices] IUseCase<ListCardioSessionsInput, ListCardioSessionsOutput> UseCase
);

public static class ListCardioSessionsController
{
    public static async Task<Ok<ListCardioSessionsOutput>> Invoke([AsParameters] ListCardioSessionsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new ListCardioSessionsInput(), ct));
}

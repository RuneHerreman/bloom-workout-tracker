using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Routes;

public sealed record GetBestEffortsRequest(
    [FromServices] IUseCase<GetBestEffortsInput, GetBestEffortsOutput> UseCase
);

public static class GetBestEffortsController
{
    public static async Task<Ok<GetBestEffortsOutput>> Invoke([AsParameters] GetBestEffortsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetBestEffortsInput(), ct));
}

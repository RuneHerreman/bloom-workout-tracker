using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Routes;

public sealed record ReadTrackFileRequest(HttpRequest Http, [FromServices] IUseCase<ReadTrackFileInput, ReadTrackFileOutput> UseCase);

public static class ReadTrackFileController
{
    public static async Task<Ok<ReadTrackFileOutput>> Invoke([AsParameters] ReadTrackFileRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new ReadTrackFileInput(request.Http.Body), ct));
}

using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Routes;

/// <param name="File">The file as reading it gave it back.</param>
public sealed record AddTrackFileBody([property: Required] string File);

/// <param name="WorkoutId">The log the file goes on.</param>
public sealed record AddTrackFileRequest(
    [FromRoute] Guid WorkoutId,
    [FromBody] AddTrackFileBody Body,
    [FromServices] IUseCase<AddTrackFileInput, AddTrackFileOutput> UseCase
);

public static class AddTrackFileController
{
    public static async Task<Ok<AddTrackFileOutput>> Invoke([AsParameters] AddTrackFileRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new AddTrackFileInput(request.WorkoutId, request.Body.File), ct));
}

using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;

public sealed record DeleteLoggedWorkoutsBody(
    [property: Required, MinLength(1), MaxLength(DeleteLoggedWorkouts.MaxPerRequest)] IReadOnlyList<Guid> Ids
);

public sealed record DeleteLoggedWorkoutsRequest(
    [FromBody] DeleteLoggedWorkoutsBody Body,
    [FromServices] IUseCase<DeleteLoggedWorkoutsInput, DeleteLoggedWorkoutsOutput> UseCase
);

public static class DeleteLoggedWorkoutsController
{
    public static async Task<Ok<DeleteLoggedWorkoutsOutput>> Invoke([AsParameters] DeleteLoggedWorkoutsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new DeleteLoggedWorkoutsInput(request.Body.Ids), ct));
}

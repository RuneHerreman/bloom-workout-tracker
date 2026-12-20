using System.ComponentModel.DataAnnotations;
using Bloom.Application.CardioFueling;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.CardioFuel;

public sealed record LogFuelIntakeBody(
    DateTime At,
    [Range(1, 2880)] int Minutes,
    [Range(0, 5000)] int Grams,
    [Required] string Stomach);

public sealed record LogFuelIntakeRequest(
    [FromServices] IUseCase<LogFuelIntakeInput, LogFuelIntakeOutput> UseCase,
    [FromRoute] Guid WorkoutId,
    [FromBody] LogFuelIntakeBody Body
);

public static class LogFuelIntakeController
{
    public static async Task<Ok<LogFuelIntakeOutput>> Invoke([AsParameters] LogFuelIntakeRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new LogFuelIntakeInput(
            request.WorkoutId, request.Body.At, request.Body.Minutes, request.Body.Grams, request.Body.Stomach), ct));
}

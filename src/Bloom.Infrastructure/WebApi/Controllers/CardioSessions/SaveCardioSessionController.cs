using System.ComponentModel.DataAnnotations;
using Bloom.Application.CardioSessions;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.CardioSessions;

public sealed record CardioStepBody(
    [Required] string Kind,
    [Required] string EndsBy,
    [Range(1, 200000)] int Amount,
    [Required] string Target,
    int? TargetValue = null);

public sealed record CardioBlockBody(
    [Range(1, 50)] int Repeats,
    [Required, MinLength(1), MaxLength(10)] IReadOnlyList<CardioStepBody> Steps);

public sealed record SaveCardioSessionBody(
    [Required, StringLength(100)] string Name,
    [Required] string Sport,
    DateOnly? Date,
    [Required, MinLength(1), MaxLength(30)] IReadOnlyList<CardioBlockBody> Blocks);

public sealed record SaveCardioSessionRequest(
    [FromServices] IUseCase<SaveCardioSessionInput, SaveCardioSessionOutput> UseCase,
    [FromRoute] Guid Id,
    [FromBody] SaveCardioSessionBody Body
);

public static class SaveCardioSessionController
{
    public static async Task<Ok<SaveCardioSessionOutput>> Invoke([AsParameters] SaveCardioSessionRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new SaveCardioSessionInput(
            request.Id, request.Body.Name, request.Body.Sport, request.Body.Date,
            [.. request.Body.Blocks.Select(b => new CardioBlockData(b.Repeats,
                [.. b.Steps.Select(s => new CardioStepData(s.Kind, s.EndsBy, s.Amount, s.Target, s.TargetValue))]))]), ct));
}

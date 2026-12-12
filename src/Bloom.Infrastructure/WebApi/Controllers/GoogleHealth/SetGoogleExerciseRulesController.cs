using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.GoogleHealth;
using Bloom.Domain.GoogleHealth;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;

/// <param name="Mode">Inbox: every workout waits for a decision. Auto: the ones matching the rules are logged at once. Off: workouts aren't fetched.</param>
/// <param name="MinMinutes">With Auto: shorter workouts wait in the inbox.</param>
/// <param name="Categories">With Auto: the kinds logged at once (running, cycling, walking, swimming, strength, other); empty means all.</param>
public sealed record SetGoogleExerciseRulesBody(
    GoogleExerciseMode Mode,
    [property: Range(0, GoogleHealthConnection.MaxExerciseMinutes)] int MinMinutes,
    IReadOnlyList<string> Categories
);

public sealed record SetGoogleExerciseRulesRequest(
    [FromBody] SetGoogleExerciseRulesBody Body,
    [FromServices] IUseCase<SetGoogleExerciseRulesInput, SetGoogleExerciseRulesOutput> UseCase
);

public static class SetGoogleExerciseRulesController
{
    public static async Task<NoContent> Invoke([AsParameters] SetGoogleExerciseRulesRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new SetGoogleExerciseRulesInput(request.Body.Mode, request.Body.MinMinutes, request.Body.Categories), ct);
        return TypedResults.NoContent();
    }
}

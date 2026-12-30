using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Injuries;
using Bloom.Domain.Injuries;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Injuries;

/// <param name="Area">Neck, Shoulder, Elbow, Wrist, Chest, UpperBack, LowerBack, Hip, Thigh, Knee, Calf or Ankle.</param>
/// <param name="Side">Left or Right; null for both.</param>
/// <param name="End">The last day with it; null = still there.</param>
/// <param name="Avoid">The exercises to avoid.</param>
/// <param name="Fine">Suggested exercises the user says are fine.</param>
public sealed record InjuryBody(
    [Required, MaxLength(20)] string Area, DateOnly Start, [Required, MaxLength(Injury.MaxExercises)] IReadOnlyList<Guid> Avoid,
    [Required, MaxLength(Injury.MaxExercises)] IReadOnlyList<Guid> Fine, [MaxLength(10)] string? Side = null, DateOnly? End = null)
{
    internal SaveInjuryInput ToInput(Guid? id) => new(id, Area, Side, Start, End, Avoid, Fine);
}

public sealed record CreateInjuryRequest(
    [FromServices] IUseCase<SaveInjuryInput, SaveInjuryOutput> UseCase,
    [FromBody] InjuryBody Body
);

public static class CreateInjuryController
{
    public static async Task<Ok<SaveInjuryOutput>> Invoke([AsParameters] CreateInjuryRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(request.Body.ToInput(null), ct));
}

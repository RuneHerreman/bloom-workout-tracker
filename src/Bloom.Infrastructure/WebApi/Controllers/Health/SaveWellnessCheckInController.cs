using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

/// <summary>Five answers from 1 to 5. A 5 is the worst for fatigue, soreness and stress, and the best for sleep quality and mood.</summary>
/// <param name="Date">The client's date, yyyy-MM-dd.</param>
public sealed record SaveWellnessCheckInBody(
    [Required] DateOnly? Date,
    [Range(1, 5)] int Fatigue,
    [Range(1, 5)] int SleepQuality,
    [Range(1, 5)] int Soreness,
    [Range(1, 5)] int Stress,
    [Range(1, 5)] int Mood
);

public sealed record SaveWellnessCheckInRequest(
    [FromBody] SaveWellnessCheckInBody Body,
    [FromServices] IUseCase<SaveWellnessCheckInInput, SaveWellnessCheckInOutput> UseCase
);

public static class SaveWellnessCheckInController
{
    public static async Task<NoContent> Invoke([AsParameters] SaveWellnessCheckInRequest request, CancellationToken ct)
    {
        var b = request.Body;
        await request.UseCase.Execute(new SaveWellnessCheckInInput(b.Date!.Value, b.Fatigue, b.SleepQuality, b.Soreness, b.Stress, b.Mood), ct);
        return TypedResults.NoContent();
    }
}

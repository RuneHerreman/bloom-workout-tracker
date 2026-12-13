using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;

public sealed record SetPeakBody(
    [property: Range(0, 1000)] int ExerciseOrder,
    [property: Range(0, 1000)] int SetOrder,
    [property: Range(0, 172_800)] int Second
);

public sealed record ConfirmSetHeartRatePeaksBody(
    [property: Required, MaxLength(ConfirmSetHeartRatePeaks.MaxPeaks)] IReadOnlyList<SetPeakBody> Peaks
);

public sealed record ConfirmSetHeartRatePeaksRequest(
    [FromRoute] Guid LoggedWorkoutId,
    [FromBody] ConfirmSetHeartRatePeaksBody Body,
    [FromServices] IUseCase<ConfirmSetHeartRatePeaksInput> UseCase
);

public static class ConfirmSetHeartRatePeaksController
{
    public static async Task<NoContent> Invoke([AsParameters] ConfirmSetHeartRatePeaksRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new ConfirmSetHeartRatePeaksInput(request.LoggedWorkoutId,
            [.. request.Body.Peaks.Select(p => new SetHeartRatePeak(p.ExerciseOrder, p.SetOrder, p.Second))]), ct);
        return TypedResults.NoContent();
    }
}

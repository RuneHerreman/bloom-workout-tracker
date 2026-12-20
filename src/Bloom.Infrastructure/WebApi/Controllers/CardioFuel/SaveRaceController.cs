using System.ComponentModel.DataAnnotations;
using Bloom.Application.CardioFueling;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.CardioFuel;

public sealed record SaveRaceBody(
    [Required, StringLength(100)] string Name,
    DateOnly Date,
    TimeOnly StartTime,
    [Required] string Sport,
    decimal? DistanceKm,
    [Range(1, 2880)] int Minutes,
    int? SwimMinutes = null,
    int? BikeMinutes = null);

public sealed record SaveRaceRequest(
    [FromServices] IUseCase<SaveRaceInput, SaveRaceOutput> UseCase,
    [FromRoute] Guid Id,
    [FromBody] SaveRaceBody Body
);

public static class SaveRaceController
{
    public static async Task<Ok<SaveRaceOutput>> Invoke([AsParameters] SaveRaceRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new SaveRaceInput(
            request.Id, request.Body.Name, request.Body.Date, request.Body.StartTime, request.Body.Sport,
            request.Body.DistanceKm, request.Body.Minutes, request.Body.SwimMinutes, request.Body.BikeMinutes), ct));
}

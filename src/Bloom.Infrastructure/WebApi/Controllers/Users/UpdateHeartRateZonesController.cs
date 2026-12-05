using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Domain.Users.ValueObjects;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record UpdateHeartRateZonesRequest(
    [FromBody] UpdateHeartRateZonesBody Body,
    [FromServices] IUseCase<UpdateHeartRateZonesInput, UpdateHeartRateZonesOutput> UseCase
);

/// <param name="Method">How the bounds are calculated: MaxHr, HeartRateReserve or Lthr.</param>
/// <param name="MaxHr">Needed by MaxHr and HeartRateReserve.</param>
/// <param name="RestingHr">Needed by HeartRateReserve.</param>
/// <param name="Lthr">Needed by Lthr.</param>
/// <param name="UpperBounds">Optional hand-edited upper bpm of zones 1 to 4; left out, they are calculated from the method.</param>
public sealed record UpdateHeartRateZonesBody(
    HeartRateZoneMethod Method,
    [property: Range(HeartRateZones.MinHr, HeartRateZones.MaxHrLimit)] int? MaxHr,
    [property: Range(HeartRateZones.MinHr, HeartRateZones.MaxHrLimit)] int? RestingHr,
    [property: Range(HeartRateZones.MinHr, HeartRateZones.MaxHrLimit)] int? Lthr,
    [property: MinLength(HeartRateZones.ZoneCount - 1), MaxLength(HeartRateZones.ZoneCount - 1)] int[]? UpperBounds);

public static class UpdateHeartRateZonesController
{
    public static async Task<Ok<UpdateHeartRateZonesOutput>> Invoke([AsParameters] UpdateHeartRateZonesRequest request, CancellationToken ct)
    {
        var b = request.Body;
        return TypedResults.Ok(await request.UseCase.Execute(new UpdateHeartRateZonesInput(b.Method, b.MaxHr, b.RestingHr, b.Lthr, b.UpperBounds), ct));
    }
}

using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Domain.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record UpdateGearLimitRequest(
    [FromBody] UpdateGearLimitBody Body,
    [FromServices] IUseCase<UpdateGearLimitInput, UpdateGearLimitOutput> UseCase
);

/// <param name="Km">Kilometres until it's due, 0 for never, or null for the usual limit of its kind.</param>
public sealed record UpdateGearLimitBody(
    [Required] string Name,
    [Range(0, User.MaxGearLimitKm)] int? Km
);

public static class UpdateGearLimitController
{
    public static async Task<NoContent> Invoke(
        [AsParameters] UpdateGearLimitRequest request,
        CancellationToken ct
    )
    {
        await request.UseCase.Execute(new UpdateGearLimitInput(request.Body.Name, request.Body.Km), ct);
        return TypedResults.NoContent();
    }
}

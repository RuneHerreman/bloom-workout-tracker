using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record CheckPasswordResetRequest(
    [FromBody] CheckPasswordResetBody Body,
    [FromServices] IUseCase<CheckPasswordResetInput, CheckPasswordResetOutput> UseCase
);

public sealed record CheckPasswordResetBody(
    [Required, MaxLength(128)] string Token
);

public static class CheckPasswordResetController
{
    public static async Task<Ok<CheckPasswordResetOutput>> Invoke([AsParameters] CheckPasswordResetRequest request, CancellationToken ct)
    {
        return TypedResults.Ok(await request.UseCase.Execute(new CheckPasswordResetInput(request.Body.Token), ct));
    }
}

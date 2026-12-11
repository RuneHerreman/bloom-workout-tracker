using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record ResetPasswordRequest(
    [FromBody] ResetPasswordBody Body,
    [FromServices] IUseCase<ResetPasswordInput, ResetPasswordOutput> UseCase
);

public sealed record ResetPasswordBody(
    [Required, MaxLength(128)] string Token,
    [Required, MinLength(8)] string NewPassword
);

public static class ResetPasswordController
{
    public static async Task<NoContent> Invoke([AsParameters] ResetPasswordRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new ResetPasswordInput(request.Body.Token, request.Body.NewPassword), ct);
        return TypedResults.NoContent();
    }
}

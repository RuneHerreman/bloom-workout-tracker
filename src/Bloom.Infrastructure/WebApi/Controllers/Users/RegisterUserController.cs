using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record RegisterUserRequest(
    [FromBody] RegisterUserBody Body,
    [FromServices] IUseCase<RegisterUserInput, RegisterUserOutput> UseCase,
    [FromServices] IOptions<JwtOptions> JwtOptions,
    [FromServices] TimeProvider Clock,
    HttpContext HttpContext
);

public sealed record RegisterUserBody(
    [Required, EmailAddress] string Email,
    [Required, MinLength(8)] string Password
);

public static class RegisterUserController
{
    public static async Task<NoContent> Invoke(
        [AsParameters] RegisterUserRequest request,
        CancellationToken ct
    )
    {
        var output = await request.UseCase.Execute(new RegisterUserInput(request.Body.Email, request.Body.Password), ct);

        AuthCookie.Append(request.HttpContext, request.JwtOptions.Value, output.Token, persistent: true, request.Clock.GetUtcNow());

        return TypedResults.NoContent();
    }
}

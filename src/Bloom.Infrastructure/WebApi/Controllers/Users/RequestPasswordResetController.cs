using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record RequestPasswordResetRequest(
    [FromBody] RequestPasswordResetBody Body,
    [FromServices] IUseCase<RequestPasswordResetInput, RequestPasswordResetOutput> UseCase
);

public sealed record RequestPasswordResetBody(
    [Required, EmailAddress, MaxLength(320)] string Email
);

public static class RequestPasswordResetController
{
    public static async Task<Accepted> Invoke([AsParameters] RequestPasswordResetRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new RequestPasswordResetInput(request.Body.Email), ct);
        return TypedResults.Accepted((string?)null);
    }
}

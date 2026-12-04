using System.ComponentModel.DataAnnotations;
using Bloom.Application.AccessTokens;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.AccessTokens;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.AccessTokens;

/// <param name="Name">What the token is for, e.g. "Health Connect bridge".</param>
/// <param name="Scopes">Any of ingest:write, read and write.</param>
/// <param name="ExpiresInDays">Days until the token stops working; leave out for a token that never expires.</param>
public sealed record CreateAccessTokenBody(
    [Required, StringLength(AccessToken.MaxNameLength, MinimumLength = 1)] string Name,
    [Required, MinLength(1)] IReadOnlyList<string> Scopes,
    [Range(1, AccessToken.MaxLifetimeDays)] int? ExpiresInDays = null
);

/// <param name="Secret">The token to send as "Authorization: Bearer …". Shown only now: Bloom stores just its hash.</param>
public sealed record CreateAccessTokenResponse(AccessTokenData Token, string Secret);

public sealed record CreateAccessTokenRequest(
    [FromBody] CreateAccessTokenBody Body,
    [FromServices] IUseCase<CreateAccessTokenInput, CreateAccessTokenOutput> UseCase
);

public static class CreateAccessTokenController
{
    public static async Task<Ok<CreateAccessTokenResponse>> Invoke([AsParameters] CreateAccessTokenRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(
            new CreateAccessTokenInput(request.Body.Name, request.Body.Scopes, request.Body.ExpiresInDays), ct);
        return TypedResults.Ok(new CreateAccessTokenResponse(output.Token, output.Secret));
    }
}

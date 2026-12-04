using Bloom.Application.AccessTokens;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.AccessTokens;

public sealed record ListAccessTokensRequest(
    [FromServices] IUseCase<ListAccessTokensInput, ListAccessTokensOutput> UseCase
);

public static class ListAccessTokensController
{
    public static async Task<Ok<IReadOnlyList<AccessTokenData>>> Invoke([AsParameters] ListAccessTokensRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new ListAccessTokensInput(), ct);
        return TypedResults.Ok(output.Tokens);
    }
}

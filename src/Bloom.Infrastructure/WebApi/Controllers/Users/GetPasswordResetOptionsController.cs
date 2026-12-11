using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record GetPasswordResetOptionsRequest(
    [FromServices] IUseCase<GetPasswordResetOptionsInput, GetPasswordResetOptionsOutput> UseCase
);

public static class GetPasswordResetOptionsController
{
    public static async Task<Ok<GetPasswordResetOptionsOutput>> Invoke([AsParameters] GetPasswordResetOptionsRequest request, CancellationToken ct)
    {
        return TypedResults.Ok(await request.UseCase.Execute(new GetPasswordResetOptionsInput(), ct));
    }
}

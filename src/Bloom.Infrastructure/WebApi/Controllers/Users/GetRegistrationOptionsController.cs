using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

public sealed record GetRegistrationOptionsRequest(
    [FromServices] IUseCase<GetRegistrationOptionsInput, GetRegistrationOptionsOutput> UseCase
);

public static class GetRegistrationOptionsController
{
    public static async Task<Ok<GetRegistrationOptionsOutput>> Invoke([AsParameters] GetRegistrationOptionsRequest request, CancellationToken ct)
    {
        return TypedResults.Ok(await request.UseCase.Execute(new GetRegistrationOptionsInput(), ct));
    }
}

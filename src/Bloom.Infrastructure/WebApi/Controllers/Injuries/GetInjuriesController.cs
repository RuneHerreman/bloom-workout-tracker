using Bloom.Application.Contracts.Ports;
using Bloom.Application.Injuries;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Injuries;

public sealed record GetInjuriesRequest([FromServices] IUseCase<GetInjuriesInput, GetInjuriesOutput> UseCase);

public static class GetInjuriesController
{
    public static async Task<Ok<GetInjuriesOutput>> Invoke([AsParameters] GetInjuriesRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetInjuriesInput(), ct));
}

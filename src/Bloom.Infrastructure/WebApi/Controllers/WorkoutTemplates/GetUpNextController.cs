using Bloom.Application.Contracts.Ports;
using Bloom.Application.WorkoutTemplates;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.WorkoutTemplates;

public sealed record GetUpNextRequest(
    [FromServices] IUseCase<GetUpNextInput, GetUpNextOutput> UseCase
);

public static class GetUpNextController
{
    public static async Task<Ok<GetUpNextOutput>> Invoke([AsParameters] GetUpNextRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetUpNextInput(), ct));
}

using Bloom.Application.Contracts.Ports;
using Bloom.Application.Programs;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Programs;

public sealed record ListProgramsRequest(
    [FromServices] IUseCase<ListProgramsInput, ListProgramsOutput> UseCase
);

public static class ListProgramsController
{
    public static async Task<Ok<ListProgramsOutput>> Invoke([AsParameters] ListProgramsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new ListProgramsInput(), ct));
}

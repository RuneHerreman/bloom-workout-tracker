using Bloom.Application.Contracts.Ports;
using Bloom.Application.Programs;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Programs;

public sealed record DeleteProgramRequest(
    [FromServices] IUseCase<DeleteProgramInput, DeleteProgramOutput> UseCase,
    [FromRoute] Guid Id
);

public static class DeleteProgramController
{
    public static async Task<NoContent> Invoke([AsParameters] DeleteProgramRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new DeleteProgramInput(request.Id), ct);
        return TypedResults.NoContent();
    }
}

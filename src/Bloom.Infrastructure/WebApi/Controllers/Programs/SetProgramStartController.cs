using Bloom.Application.Contracts.Ports;
using Bloom.Application.Programs;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Programs;

/// <param name="StartDate">The first day (yyyy-MM-dd); null stops the program.</param>
public sealed record SetProgramStartBody(DateOnly? StartDate = null, bool Repeats = false);

public sealed record SetProgramStartRequest(
    [FromServices] IUseCase<SetProgramStartInput, SetProgramStartOutput> UseCase,
    [FromRoute] Guid Id,
    [FromBody] SetProgramStartBody Body
);

public static class SetProgramStartController
{
    public static async Task<Ok<SetProgramStartOutput>> Invoke([AsParameters] SetProgramStartRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(
            new SetProgramStartInput(request.Id, request.Body.StartDate, request.Body.Repeats), ct));
}

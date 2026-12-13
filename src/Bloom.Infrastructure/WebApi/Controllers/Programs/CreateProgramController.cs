using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Programs;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Programs;

public sealed record CreateProgramBody(
    [Required, StringLength(100)] string Name,
    [Required] List<ProgramDayData> Days,
    [Required, MinLength(1), MaxLength(16)] List<ProgramWeekData> Weeks);

public sealed record CreateProgramRequest(
    [FromServices] IUseCase<SaveProgramInput, SaveProgramOutput> UseCase,
    [FromBody] CreateProgramBody Body
);

public static class CreateProgramController
{
    public static async Task<Ok<SaveProgramOutput>> Invoke([AsParameters] CreateProgramRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(
            new SaveProgramInput(null, request.Body.Name, request.Body.Days, request.Body.Weeks), ct));
}

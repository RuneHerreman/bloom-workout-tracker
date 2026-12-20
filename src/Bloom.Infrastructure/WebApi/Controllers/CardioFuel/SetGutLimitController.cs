using System.ComponentModel.DataAnnotations;
using Bloom.Application.CardioFueling;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.CardioFuel;

public sealed record SetGutLimitBody([Range(30, 90)] int GramsPerHour);

public sealed record SetGutLimitRequest(
    [FromServices] IUseCase<SetGutLimitInput, SetGutLimitOutput> UseCase,
    [FromBody] SetGutLimitBody Body
);

public static class SetGutLimitController
{
    public static async Task<Ok<SetGutLimitOutput>> Invoke([AsParameters] SetGutLimitRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new SetGutLimitInput(request.Body.GramsPerHour), ct));
}

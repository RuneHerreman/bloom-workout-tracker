using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Bloom.Domain.TrainingPrograms;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.SickDays;

/// <param name="LastDay">The last sick day.</param>
/// <param name="Today">The client's date.</param>
/// <param name="Program">Where to pick the program up; null leaves it on the calendar.</param>
public sealed record EndSickPeriodBody(DateOnly LastDay, DateOnly Today, ProgramReturnChoice? Program = null);

public sealed record EndSickPeriodRequest(
    [FromServices] IUseCase<EndSickPeriodInput, EndSickPeriodOutput> UseCase,
    [FromRoute] Guid Id,
    [FromBody] EndSickPeriodBody Body
);

public static class EndSickPeriodController
{
    public static async Task<Ok<EndSickPeriodOutput>> Invoke([AsParameters] EndSickPeriodRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new EndSickPeriodInput(request.Id, request.Body.LastDay, request.Body.Today, request.Body.Program), ct));
}

using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.SickDays;

/// <param name="LastDay">The last sick day, as it would be saved.</param>
/// <param name="Today">The client's date.</param>
public sealed record GetSickReturnRequest(
    [FromServices] IUseCase<GetSickReturnInput, GetSickReturnOutput> UseCase,
    [FromRoute] Guid Id,
    [FromQuery] DateOnly LastDay,
    [FromQuery] DateOnly Today
);

public static class GetSickReturnController
{
    public static async Task<Ok<GetSickReturnOutput>> Invoke([AsParameters] GetSickReturnRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetSickReturnInput(request.Id, request.LastDay, request.Today), ct));
}

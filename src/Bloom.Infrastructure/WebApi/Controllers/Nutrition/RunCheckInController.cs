using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Today">The client's date (yyyy-MM-dd).</param>
public sealed record RunCheckInRequest(
    [FromQuery] DateOnly Today,
    [FromServices] IUseCase<RunCheckInInput, RunCheckInOutput> UseCase
);

public static class RunCheckInController
{
    public static async Task<Ok<CheckInData>> Invoke([AsParameters] RunCheckInRequest request, CancellationToken ct) =>
        TypedResults.Ok((await request.UseCase.Execute(new RunCheckInInput(request.Today), ct)).CheckIn);
}

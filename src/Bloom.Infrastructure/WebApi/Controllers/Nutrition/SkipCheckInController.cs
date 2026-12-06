using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record SkipCheckInRequest(
    [FromRoute] Guid CheckInId,
    [FromServices] IUseCase<SkipCheckInInput, SkipCheckInOutput> UseCase
);

public static class SkipCheckInController
{
    public static async Task<Ok<CheckInData>> Invoke([AsParameters] SkipCheckInRequest request, CancellationToken ct) =>
        TypedResults.Ok((await request.UseCase.Execute(new SkipCheckInInput(request.CheckInId), ct)).CheckIn);
}

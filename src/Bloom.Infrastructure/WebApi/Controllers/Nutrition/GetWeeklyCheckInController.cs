using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public sealed record GetWeeklyCheckInRequest(
    [FromServices] IUseCase<GetWeeklyCheckInInput, GetWeeklyCheckInOutput> UseCase
);

public static class GetWeeklyCheckInController
{
    public static async Task<Ok<GetWeeklyCheckInOutput>> Invoke([AsParameters] GetWeeklyCheckInRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetWeeklyCheckInInput(), ct));
}

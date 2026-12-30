using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.SickDays;

public sealed record GetSickPeriodsRequest([FromServices] IUseCase<GetSickPeriodsInput, GetSickPeriodsOutput> UseCase);

public static class GetSickPeriodsController
{
    public static async Task<Ok<GetSickPeriodsOutput>> Invoke([AsParameters] GetSickPeriodsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetSickPeriodsInput(), ct));
}

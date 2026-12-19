using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Body;

public sealed record GetWeightNoiseRequest(
    [FromQuery] DateOnly? Today,
    [FromServices] IUseCase<GetWeightNoiseInput, GetWeightNoiseOutput> UseCase
);

public static class GetWeightNoiseController
{
    public static async Task<Ok<GetWeightNoiseOutput>> Invoke([AsParameters] GetWeightNoiseRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetWeightNoiseInput(request.Today ?? DateOnly.FromDateTime(DateTime.UtcNow)), ct));
}

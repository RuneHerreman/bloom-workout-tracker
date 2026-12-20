using Bloom.Application.CardioFueling;
using Bloom.Application.Contracts.Ports;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.CardioFuel;

public sealed record GetCardioFuelRequest(
    [FromServices] IUseCase<GetCardioFuelInput, GetCardioFuelOutput> UseCase
);

public static class GetCardioFuelController
{
    public static async Task<Ok<GetCardioFuelOutput>> Invoke([AsParameters] GetCardioFuelRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetCardioFuelInput(), ct));
}

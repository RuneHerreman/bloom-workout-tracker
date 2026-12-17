using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Health;

public sealed record RemoveHealthArchiveDataRequest(
    [FromRoute] string Source,
    [FromServices] IUseCase<RemoveHealthArchiveDataInput, RemoveHealthArchiveDataOutput> UseCase
);

public static class RemoveHealthArchiveDataController
{
    public static async Task<Ok<RemoveHealthArchiveDataOutput>> Invoke([AsParameters] RemoveHealthArchiveDataRequest request, CancellationToken ct)
    {
        return TypedResults.Ok(await request.UseCase.Execute(new RemoveHealthArchiveDataInput(request.Source), ct));
    }
}

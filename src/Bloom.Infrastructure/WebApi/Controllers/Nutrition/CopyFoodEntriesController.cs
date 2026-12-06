using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="FromDate">The day to copy from.</param>
/// <param name="EntryIds">Copy only these entries; leave it out to copy the whole day.</param>
/// <param name="ClientId">Made up by the client; sending the same id again copies nothing twice.</param>
public sealed record CopyFoodEntriesBody(DateOnly FromDate, [MaxLength(200)] IReadOnlyList<Guid>? EntryIds = null, Guid? ClientId = null);

public sealed record CopyFoodEntriesRequest(
    [FromRoute] DateOnly Date,
    [FromBody] CopyFoodEntriesBody Body,
    [FromServices] IUseCase<CopyFoodEntriesInput, CopyFoodEntriesOutput> UseCase
);

public static class CopyFoodEntriesController
{
    public static async Task<Ok<CopyFoodEntriesOutput>> Invoke([AsParameters] CopyFoodEntriesRequest request, CancellationToken ct)
    {
        var b = request.Body;
        return TypedResults.Ok(await request.UseCase.Execute(new CopyFoodEntriesInput(b.FromDate, request.Date, b.EntryIds, b.ClientId), ct));
    }
}

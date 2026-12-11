using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

/// <param name="Today">The client's date, yyyy-MM-dd.</param>
public sealed record GetAssociationsRequest(
    [FromQuery][property: Required] DateOnly? Today,
    [FromServices] IUseCase<GetAssociationsInput, GetAssociationsOutput> UseCase
);

public static class GetAssociationsController
{
    public static async Task<Ok<GetAssociationsOutput>> Invoke([AsParameters] GetAssociationsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetAssociationsInput(request.Today!.Value), ct));
}

using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Goals;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Goals;

/// <param name="Today">The client's date, yyyy-MM-dd.</param>
public sealed record GetGoalsRequest(
    [FromQuery][property: Required] DateOnly? Today,
    [FromServices] IUseCase<GetGoalsInput, GetGoalsOutput> UseCase
);

public static class GetGoalsController
{
    public static async Task<Ok<GetGoalsOutput>> Invoke([AsParameters] GetGoalsRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetGoalsInput(request.Today!.Value), ct));
}

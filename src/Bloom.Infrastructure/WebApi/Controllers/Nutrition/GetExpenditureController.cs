using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Today">The client's date (yyyy-MM-dd): the estimate runs up to it.</param>
/// <param name="Weeks">Weeks of history, this week included (default 12).</param>
public sealed record GetExpenditureRequest(
    [FromQuery] DateOnly Today,
    [FromServices] IUseCase<GetExpenditureInput, GetExpenditureOutput> UseCase,
    [property: Range(1, GetExpenditure.MaxWeeks)][FromQuery] int Weeks = 12
);

public static class GetExpenditureController
{
    public static async Task<Ok<GetExpenditureOutput>> Invoke([AsParameters] GetExpenditureRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetExpenditureInput(request.Today, request.Weeks), ct));
}

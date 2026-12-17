using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Today">The client's date (yyyy-MM-dd).</param>
/// <param name="Date">Any day of the last week asked for (default today).</param>
/// <param name="Weeks">Weeks ending with that one (default 1).</param>
public sealed record GetEnergyBalanceRequest(
    [FromQuery] DateOnly Today,
    [FromServices] IUseCase<GetEnergyBalanceInput, GetEnergyBalanceOutput> UseCase,
    [FromQuery] DateOnly? Date = null,
    [property: Range(1, GetEnergyBalance.MaxWeeks)][FromQuery] int Weeks = 1
);

public static class GetEnergyBalanceController
{
    public static async Task<Ok<GetEnergyBalanceOutput>> Invoke([AsParameters] GetEnergyBalanceRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(
            new GetEnergyBalanceInput(request.Today, request.Date ?? request.Today, request.Weeks), ct));
}

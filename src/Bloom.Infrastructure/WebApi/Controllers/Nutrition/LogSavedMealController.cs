using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="ClientId">Made up by the client; sending the same id again logs nothing twice.</param>
public sealed record LogSavedMealBody(Guid SavedMealId, Guid? ClientId = null, DateTime? LoggedAt = null);

public sealed record LogSavedMealRequest(
    [FromRoute] DateOnly Date,
    [FromBody] LogSavedMealBody Body,
    [FromServices] IUseCase<LogSavedMealInput, LogSavedMealOutput> UseCase
);

public static class LogSavedMealController
{
    public static async Task<Ok<LogSavedMealOutput>> Invoke([AsParameters] LogSavedMealRequest request, CancellationToken ct)
    {
        var b = request.Body;
        return TypedResults.Ok(await request.UseCase.Execute(new LogSavedMealInput(b.SavedMealId, request.Date, b.ClientId, b.LoggedAt), ct));
    }
}

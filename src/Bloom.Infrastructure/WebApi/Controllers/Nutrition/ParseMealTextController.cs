using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Text">What was eaten, such as "2 eggs and a slice of toast".</param>
/// <param name="Today">The client's date (yyyy-MM-dd).</param>
/// <param name="At">The time being logged for.</param>
public sealed record ParseMealTextBody([Required, StringLength(500)] string Text, DateOnly Today, DateTime? At = null);

public sealed record ParseMealTextRequest(
    [FromServices] IUseCase<ParseMealTextInput, ParseMealTextOutput> UseCase,
    HttpContext Http,
    [FromBody] ParseMealTextBody Body
);

public static class ParseMealTextController
{
    public static async Task<Ok<ParseMealTextOutput>> Invoke([AsParameters] ParseMealTextRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(
            new ParseMealTextInput(request.Body.Text, request.Body.Today, request.Body.At, AppLanguage.From(request.Http.Request.Headers.AcceptLanguage)), ct));
}

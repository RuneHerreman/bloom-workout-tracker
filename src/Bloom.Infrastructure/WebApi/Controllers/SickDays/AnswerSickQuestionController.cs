using Bloom.Application.Contracts.Ports;
using Bloom.Application.SickDays;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.SickDays;

/// <param name="Today">The client's date.</param>
public sealed record AnswerSickQuestionBody(DateOnly Today);

public sealed record AnswerSickQuestionRequest(
    [FromServices] IUseCase<AnswerSickQuestionInput> UseCase,
    [FromBody] AnswerSickQuestionBody Body
);

public static class AnswerSickQuestionController
{
    public static async Task<NoContent> Invoke([AsParameters] AnswerSickQuestionRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new AnswerSickQuestionInput(request.Body.Today), ct);
        return TypedResults.NoContent();
    }
}

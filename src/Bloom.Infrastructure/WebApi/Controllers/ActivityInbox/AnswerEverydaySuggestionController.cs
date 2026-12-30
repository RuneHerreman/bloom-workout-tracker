using System.ComponentModel.DataAnnotations;
using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.ActivityInbox;

/// <param name="Source">The connected app the suggestion was about.</param>
/// <param name="Category">running, cycling, walking, swimming, strength or other.</param>
/// <param name="Accept">True adds the rule; false remembers the no, so it isn't asked again.</param>
public sealed record AnswerEverydaySuggestionBody(
    [property: Required, MaxLength(50)] string Source,
    [property: Required, MaxLength(20)] string Category,
    [property: Range(1, ActivitySourceConnection.MaxInboxMinutes)] int MaxMinutes,
    bool Accept
);

public sealed record AnswerEverydaySuggestionRequest(
    [FromBody] AnswerEverydaySuggestionBody Body,
    [FromServices] IUseCase<AnswerEverydaySuggestionInput> UseCase
);

public static class AnswerEverydaySuggestionController
{
    public static async Task<NoContent> Invoke([AsParameters] AnswerEverydaySuggestionRequest request, CancellationToken ct)
    {
        var b = request.Body;
        await request.UseCase.Execute(new AnswerEverydaySuggestionInput(b.Source, b.Category, b.MaxMinutes, b.Accept), ct);
        return TypedResults.NoContent();
    }
}

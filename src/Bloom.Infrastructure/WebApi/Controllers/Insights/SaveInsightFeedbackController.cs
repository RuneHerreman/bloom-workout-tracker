using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Insights;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Insights;

/// <param name="Outcome">As the insight has it.</param>
/// <param name="Predictor">As the insight has it.</param>
/// <param name="Useful">Leave out when not said.</param>
/// <param name="Dismissal">The insight's interval, to dismiss it; leave out to show it (again).</param>
public sealed record SaveInsightFeedbackBody(
    [Required][MaxLength(64)] string Outcome,
    [Required][MaxLength(64)] string Predictor,
    bool? Useful = null,
    InsightDismissalBody? Dismissal = null
);

/// <param name="Low">The insight's low.</param>
/// <param name="High">The insight's high.</param>
/// <param name="Step">The insight's step.</param>
public sealed record InsightDismissalBody(double Low, double High, double? Step = null);

public sealed record SaveInsightFeedbackRequest(
    [FromBody] SaveInsightFeedbackBody Body,
    [FromServices] IUseCase<SaveInsightFeedbackInput, SaveInsightFeedbackOutput> UseCase
);

public static class SaveInsightFeedbackController
{
    public static async Task<NoContent> Invoke([AsParameters] SaveInsightFeedbackRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var dismissal = b.Dismissal is { } d ? new InsightDismissal(d.Low, d.High, d.Step) : null;
        await request.UseCase.Execute(new SaveInsightFeedbackInput(b.Outcome, b.Predictor, b.Useful, dismissal), ct);
        return TypedResults.NoContent();
    }
}

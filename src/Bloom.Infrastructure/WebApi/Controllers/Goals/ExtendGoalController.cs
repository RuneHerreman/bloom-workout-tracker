using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Goals;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Goals;

/// <param name="Deadline">The new last day, yyyy-MM-dd.</param>
/// <param name="Today">The client's date, yyyy-MM-dd.</param>
public sealed record ExtendGoalBody([Required] DateOnly? Deadline, [Required] DateOnly? Today);

public sealed record ExtendGoalRequest(
    [FromRoute] Guid Id,
    [FromBody] ExtendGoalBody Body,
    [FromServices] IUseCase<ExtendGoalInput> UseCase
);

public static class ExtendGoalController
{
    public static async Task<NoContent> Invoke([AsParameters] ExtendGoalRequest request, CancellationToken ct)
    {
        await request.UseCase.Execute(new ExtendGoalInput(request.Id, request.Body.Deadline!.Value, request.Body.Today!.Value), ct);
        return TypedResults.NoContent();
    }
}

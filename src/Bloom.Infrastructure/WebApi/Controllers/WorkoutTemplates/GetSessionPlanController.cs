using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.SessionPlans;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.WorkoutTemplates;

/// <param name="Date">The client's day the session is for, yyyy-MM-dd.</param>
public sealed record GetSessionPlanRequest(
    [FromRoute] Guid TemplateId,
    [FromQuery][property: Required] DateOnly? Date,
    [FromServices] IUseCase<GetSessionPlanInput, GetSessionPlanOutput> UseCase
);

public static class GetSessionPlanController
{
    public static async Task<Ok<GetSessionPlanOutput>> Invoke([AsParameters] GetSessionPlanRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(new GetSessionPlanInput(request.TemplateId, request.Date!.Value), ct));
}

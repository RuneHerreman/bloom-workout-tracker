using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

/// <param name="Today">The client's date (yyyy-MM-dd).</param>
/// <param name="IntakeKcal">A steady daily intake.</param>
/// <param name="Weeks">How many weeks ahead.</param>
/// <param name="Training">More (+2) or fewer (-1) sessions a week than now, per kind of training.</param>
public sealed record ProjectWeightBody(
    DateOnly Today,
    [Range(ProjectWeight.MinIntakeKcal, ProjectWeight.MaxIntakeKcal)] int IntakeKcal,
    [Range(1, ProjectWeight.MaxWeeks)] int Weeks,
    IReadOnlyList<TrainingChange>? Training = null
);

public sealed record ProjectWeightRequest(
    [FromBody] ProjectWeightBody Body,
    [FromServices] IUseCase<ProjectWeightInput, ProjectWeightOutput> UseCase
);

public static class ProjectWeightController
{
    public static async Task<Ok<ProjectWeightOutput>> Invoke([AsParameters] ProjectWeightRequest request, CancellationToken ct) =>
        TypedResults.Ok(await request.UseCase.Execute(
            new ProjectWeightInput(request.Body.Today, request.Body.IntakeKcal, request.Body.Weeks, request.Body.Training), ct));
}

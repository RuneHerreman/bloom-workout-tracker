using System.ComponentModel.DataAnnotations;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.WorkoutTemplates;
using Bloom.Infrastructure.WebApi.Controllers.Exercises;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.WorkoutTemplates;

public sealed record ImportSharedTemplateRequest(
    [FromBody] SharedTemplateBody Body,
    [FromServices] IUseCase<ImportSharedTemplateInput, ImportSharedTemplateOutput> UseCase,
    [FromQuery] bool Preview = false
);

/// <summary>The template file as another server's app saved it. It holds no user data.</summary>
public sealed record SharedTemplateBody(
    [Required]
    [RegularExpression("^bloom\\.template$", ErrorMessage = "This isn't a Bloom template file")]
    string Format,

    int Version,

    [Required]
    [MaxLength(100)]
    string Name,

    [Required]
    [MaxLength(100)]
    List<TemplateExerciseBody> Exercises,

    [Required]
    [MaxLength(100)]
    List<SharedCatalogExerciseBody> CatalogExercises,

    [Required]
    [MaxLength(100)]
    List<SharedCustomExerciseBody> CustomExercises
);

public sealed record SharedCatalogExerciseBody(
    Guid Id,

    [Required]
    [MaxLength(100)]
    string Name
);

public sealed record SharedCustomExerciseBody(
    Guid Id,

    [Required]
    CustomExerciseBody Exercise
);

public sealed record ImportSharedTemplateResponse(string Name, List<ImportedExercise> Exercises, Guid? WorkoutTemplateId);

public static class ImportSharedTemplateController
{
    public static async Task<Results<Ok<ImportSharedTemplateResponse>, BadRequest>> Invoke(
        [AsParameters] ImportSharedTemplateRequest request,
        CancellationToken ct
    )
    {
        var body = request.Body;
        var output = await request.UseCase.Execute(new ImportSharedTemplateInput(
            body.Version,
            body.Name,
            body.Exercises.Select(e => e.ToInput()).ToList(),
            body.CatalogExercises.Select(e => new SharedCatalogExercise(e.Id, e.Name)).ToList(),
            body.CustomExercises.Select(e => new SharedCustomExercise(e.Id, e.Exercise.Name, e.Exercise.Description,
                e.Exercise.Type, e.Exercise.TargetMuscles, e.Exercise.BodyweightShare)).ToList(),
            request.Preview
        ), ct);

        return TypedResults.Ok(new ImportSharedTemplateResponse(output.Name, output.Exercises, output.WorkoutTemplateId));
    }
}

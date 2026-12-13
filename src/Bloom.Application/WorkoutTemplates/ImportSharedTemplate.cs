using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Data.Filters;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Users;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.WorkoutTemplates;

/// <summary>A template file from another server. With <paramref name="Preview"/> nothing is saved.</summary>
public sealed record ImportSharedTemplateInput(
    int Version,
    string Name,
    List<TemplateExerciseInput> Exercises,
    List<SharedCatalogExercise> CatalogExercises,
    List<SharedCustomExercise> CustomExercises,
    bool Preview
);

public sealed record SharedCatalogExercise(Guid Id, string Name);

public sealed record SharedCustomExercise(
    Guid Id,
    string Name,
    string Description,
    string Type,
    List<string> TargetMuscles,
    decimal? BodyweightShare
);

public sealed record ImportedExercise(string Name, int Sets, bool IsNew);

public sealed record ImportSharedTemplateOutput(string Name, List<ImportedExercise> Exercises, Guid? WorkoutTemplateId);

public class ImportSharedTemplate(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ISearchExerciseCatalogQuery catalog,
    ILogger<ImportSharedTemplate> logger
) : IUseCase<ImportSharedTemplateInput, ImportSharedTemplateOutput>
{
    public const int FormatVersion = 1;
    private const int MaxNameLength = 100;

    public async Task<ImportSharedTemplateOutput> Execute(ImportSharedTemplateInput input, CancellationToken ct = default)
    {
        if (input.Version != FormatVersion)
            throw new InvalidWorkoutTemplateException(input.Version > FormatVersion
                ? "This file comes from a newer version of Bloom. Update your server to import it."
                : "This isn't a Bloom template file.");

        var userId = currentUser.UserId;
        if (!await uow.Repo<IUserRepository>().Exists(userId))
            throw new UserNotFoundException($"User not found | Id: {userId}");

        // The catalog plus your own custom exercises: everything a file exercise can match.
        var visible = await catalog.Fetch(ExerciseDataFilters.ByProperty(null, null, null, userId.Value), ct);
        var byId = visible.ToDictionary(e => e.Id);
        var taken = visible.Select(e => e.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var custom = input.CustomExercises.ToDictionary(e => e.Id);

        var resolved = new Dictionary<Guid, (Guid Id, string Name, bool IsNew)>();
        var created = new List<Exercise>();
        var createdByKey = new Dictionary<(string, ExerciseType), (Guid, string, bool)>();
        var missing = new List<string>();

        foreach (var fileId in input.Exercises.Select(e => e.ExerciseId).Distinct())
        {
            if (custom.TryGetValue(fileId, out var shared))
            {
                var type = Enum.Parse<ExerciseType>(shared.Type, ignoreCase: true);
                var name = shared.Name.Trim();
                var mine = visible.FirstOrDefault(e => e.OwnerUserId == userId.Value
                    && e.Name.Equals(name, StringComparison.OrdinalIgnoreCase)
                    && e.Type == type.ToString());

                if (mine is not null)
                {
                    resolved[fileId] = (mine.Id, mine.Name, false);
                    continue;
                }

                var key = (name.ToLowerInvariant(), type);
                if (!createdByKey.TryGetValue(key, out var made))
                {
                    var exercise = Exercise.CreateCustom(userId, FreeName(name, taken), shared.Description, type,
                        shared.TargetMuscles, bodyweightShare: shared.BodyweightShare);
                    created.Add(exercise);
                    createdByKey[key] = made = (exercise.Id.Value, exercise.Name.Value, true);
                }
                resolved[fileId] = made;
            }
            else if (byId.TryGetValue(fileId, out var known) && known.OwnerUserId is null)
                resolved[fileId] = (known.Id, known.Name, false);
            else
                missing.Add(input.CatalogExercises.FirstOrDefault(e => e.Id == fileId)?.Name ?? fileId.ToString());
        }

        if (missing.Count > 0)
            throw new InvalidWorkoutTemplateException(
                $"Your server doesn't have: {string.Join(", ", missing)}. Update it and import the file again.");

        var exercises = input.Exercises.OrderBy(e => e.Order).ToList();
        var template = WorkoutTemplate.Create(userId, input.Name,
            exercises.Select(e => (e with { ExerciseId = resolved[e.ExerciseId].Id }).ToTemplateExercise()).ToList());

        var preview = exercises
            .Select(e => new ImportedExercise(resolved[e.ExerciseId].Name, e.Sets.Count, resolved[e.ExerciseId].IsNew))
            .ToList();

        if (input.Preview)
            return new ImportSharedTemplateOutput(template.Name.Value, preview, null);

        var exerciseRepo = uow.Repo<IExerciseRepository>();
        foreach (var exercise in created)
            await exerciseRepo.Save(exercise);
        await uow.Repo<IWorkoutTemplateRepository>().Save(template);
        await uow.Do(ct);

        logger.LogInformation("Shared template imported | Id: {Id} - User: {UserId} - New exercises: {Count}",
            template.Id, userId, created.Count);

        return new ImportSharedTemplateOutput(template.Name.Value, preview, template.Id.Value);
    }

    /// <summary>A name no visible exercise has: the same name with another type, or a catalog one, gets a suffix.</summary>
    private static string FreeName(string name, HashSet<string> taken)
    {
        var free = name;
        for (var n = 1; !taken.Add(free); n++)
        {
            var suffix = n == 1 ? " (shared)" : $" (shared {n})";
            free = name[..Math.Min(name.Length, MaxNameLength - suffix.Length)] + suffix;
        }
        return free;
    }
}

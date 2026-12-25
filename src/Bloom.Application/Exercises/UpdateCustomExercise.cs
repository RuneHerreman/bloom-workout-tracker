using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Routes;
using Bloom.Domain.Shared;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Exercises;

public sealed record UpdateCustomExerciseInput(
    Guid ExerciseId,
    string Name,
    string Description,
    string Type,
    List<string> TargetMuscles,
    decimal? BodyweightShare = null,
    // The one or two of TargetMuscles it mainly works; null or empty: the first.
    List<string>? MainMuscles = null,
    // Run, Ride, Swim, Walk, Hike or Row for a cardio exercise; null for none.
    string? Discipline = null
);

public sealed record UpdateCustomExerciseOutput(Guid ExerciseId);

public class UpdateCustomExercise(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<UpdateCustomExercise> logger
) : IUseCase<UpdateCustomExerciseInput, UpdateCustomExerciseOutput>
{
    public async Task<UpdateCustomExerciseOutput> Execute(UpdateCustomExerciseInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        logger.LogInformation("Updating custom Exercise | Id: {Id} - User: {UserId}", input.ExerciseId, userId);

        var exerciseRepo = uow.Repo<IExerciseRepository>();
        var exercise = await exerciseRepo.ById(EntityId.New<ExerciseId>(input.ExerciseId));

        if (!exercise.HasValue)
            throw new ExerciseNotFoundException(input.ExerciseId);

        if (exercise.Value.OwnerUserId != userId)
            throw new ExerciseAccessDeniedException($"User {userId} does not own custom exercise {input.ExerciseId}");

        // Per-user uniqueness: block colliding with a global catalog name or another of
        // this user's own custom exercises (renaming onto itself is allowed).
        var existing = await exerciseRepo.ByNameForUser(input.Name, userId, ct);
        if (existing.HasValue && existing.Value.Id != exercise.Value.Id)
            throw new ExerciseAlreadyExistsException(input.Name);

        var (oldName, oldDiscipline) = (exercise.Value.Name.Value, exercise.Value.Discipline);
        try
        {
            exercise.Value.Update(
                input.Name,
                input.Description,
                Enum.Parse<ExerciseType>(input.Type, ignoreCase: true),
                input.TargetMuscles,
                bodyweightShare: input.BodyweightShare,
                mainMuscles: input.MainMuscles,
                discipline: input.Discipline is { } d ? Enum.Parse<CardioDiscipline>(d, ignoreCase: true) : null
            );
        }
        catch (ArgumentException e) { throw new InvalidExerciseException(e.Message); }

        await exerciseRepo.Save(exercise.Value);
        // Now a run (or no longer one): its recorded activities are looked through for best efforts again.
        if (exercise.Value.Discipline != oldDiscipline)
        {
            var routes = uow.Repo<IActivityRouteRepository>();
            foreach (var route in await routes.OfSport(userId, oldName, ct))
            {
                route.Describe(exercise.Value.Name.Value, route.StartedAt);
                route.SetBestEfforts(null);
                await routes.Save(route);
            }
        }
        await uow.Do(ct);

        logger.LogInformation("Custom Exercise updated | Id: {Id} - User: {UserId}", exercise.Value.Id, userId);

        return new UpdateCustomExerciseOutput(exercise.Value.Id.Value);
    }
}

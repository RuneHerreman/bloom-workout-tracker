using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Exercises;

/// <param name="Step">The step to round this exercise's suggested weights to; null: learn it from the logs again.</param>
public sealed record SetExerciseWeightStepInput(Guid ExerciseId, double? Step);

public sealed record SetExerciseWeightStepOutput;

/// <summary>Sets the weight step of one exercise for this user, so it holds in every template, program day and log (#340).</summary>
public class SetExerciseWeightStep(IUnitOfWork uow, ICurrentUser currentUser, ISearchExerciseCatalogQuery catalog)
    : IUseCase<SetExerciseWeightStepInput, SetExerciseWeightStepOutput>
{
    public async Task<SetExerciseWeightStepOutput> Execute(SetExerciseWeightStepInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        if ((await catalog.Fetch(e => e.Id == input.ExerciseId && (e.OwnerUserId == null || e.OwnerUserId == userId.Value), ct)).FirstOrDefault() is null)
            throw new ExerciseNotFoundException(input.ExerciseId);
        var repo = uow.Repo<IUserRepository>();
        var user = await repo.ById(userId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {userId.Value}");

        var steps = new Dictionary<Guid, double>(user.Value.Preferences.ExerciseWeightSteps);
        if (input.Step is { } step) steps[input.ExerciseId] = step;
        else steps.Remove(input.ExerciseId);
        user.Value.UpdatePreferences(new PreferenceChanges { ExerciseWeightSteps = steps });

        await repo.Save(user.Value);
        await uow.Do(ct);
        return new SetExerciseWeightStepOutput();
    }
}

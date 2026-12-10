using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="From">The client's date: the targets apply from this day on, earlier days keep theirs. Null = today (UTC).</param>
public sealed record SetNutritionTargetsInput(int Kcal, int ProteinG, int CarbsG, int FatG, DateOnly? From = null);

public sealed record SetNutritionTargetsOutput(NutritionTargetsData Targets);

/// <summary>Sets your daily calorie and macro targets (by hand, or from the macro calculator).</summary>
public class SetNutritionTargets(IUnitOfWork uow, ICurrentUser currentUser, ITrainingDaysQuery trainingDays, TimeProvider time, ILogger<SetNutritionTargets> logger)
    : IUseCase<SetNutritionTargetsInput, SetNutritionTargetsOutput>
{
    public async Task<SetNutritionTargetsOutput> Execute(SetNutritionTargetsInput input, CancellationToken ct = default)
    {
        if (!NutritionTargets.IsValid(input.Kcal, input.ProteinG, input.CarbsG, input.FatG))
            throw new InvalidNutritionException(
                $"Targets need {NutritionTargets.MinKcal}–{NutritionTargets.MaxKcal} kcal and 0–{NutritionTargets.MaxGrams} g per macro.");
        var from = input.From ?? DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        NutritionInput.Date(from);

        var repo = uow.Repo<INutritionTargetsRepository>();
        var targets = await repo.ForUser(currentUser.UserId, ct);
        var goal = await uow.Repo<INutritionGoalRepository>().ForUser(currentUser.UserId, ct);
        var split = await TrainingDayTargets.SplitFor(uow, trainingDays, currentUser.UserId, goal, from, ct);
        if (targets is null)
            targets = NutritionTargets.Create(currentUser.UserId, from, input.Kcal, input.ProteinG, input.CarbsG, input.FatG, split);
        else
            targets.Set(from, input.Kcal, input.ProteinG, input.CarbsG, input.FatG, split);
        await repo.Save(targets);
        await uow.Do(ct);

        logger.LogInformation("Nutrition targets set | User: {UserId}", currentUser.UserId);
        return new SetNutritionTargetsOutput(targets.Current.ToData());
    }
}

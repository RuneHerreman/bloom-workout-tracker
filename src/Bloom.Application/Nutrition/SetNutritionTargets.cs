using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

public sealed record SetNutritionTargetsInput(int Kcal, int ProteinG, int CarbsG, int FatG);

public sealed record SetNutritionTargetsOutput(NutritionTargetsData Targets);

/// <summary>Sets your daily calorie and macro targets (by hand, or from the macro calculator).</summary>
public class SetNutritionTargets(IUnitOfWork uow, ICurrentUser currentUser, ILogger<SetNutritionTargets> logger)
    : IUseCase<SetNutritionTargetsInput, SetNutritionTargetsOutput>
{
    public async Task<SetNutritionTargetsOutput> Execute(SetNutritionTargetsInput input, CancellationToken ct = default)
    {
        if (!NutritionTargets.IsValid(input.Kcal, input.ProteinG, input.CarbsG, input.FatG))
            throw new InvalidNutritionException(
                $"Targets need {NutritionTargets.MinKcal}–{NutritionTargets.MaxKcal} kcal and 0–{NutritionTargets.MaxGrams} g per macro.");

        var repo = uow.Repo<INutritionTargetsRepository>();
        var targets = await repo.ForUser(currentUser.UserId, ct);
        if (targets is null)
            targets = NutritionTargets.Create(currentUser.UserId, input.Kcal, input.ProteinG, input.CarbsG, input.FatG);
        else
            targets.Set(input.Kcal, input.ProteinG, input.CarbsG, input.FatG);
        await repo.Save(targets);
        await uow.Do(ct);

        logger.LogInformation("Nutrition targets set | User: {UserId}", currentUser.UserId);
        return new SetNutritionTargetsOutput(targets.ToData());
    }
}

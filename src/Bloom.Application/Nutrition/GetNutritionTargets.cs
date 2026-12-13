using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

/// <param name="Date">The day to show targets for; null for the latest targets.</param>
public sealed record GetNutritionTargetsInput(DateOnly? Date = null);

/// <param name="Targets">Null until targets were set (or, for a date, when none applied yet that day).</param>
/// <param name="Steps">That day's step adjustment, already in the targets' calories; null when there is none.</param>
public sealed record GetNutritionTargetsOutput(NutritionTargetsData? Targets, StepAdjustmentData? Steps = null);

/// <summary>Your daily calorie and macro targets, if you set them: the latest, or the ones that applied on a day.</summary>
public class GetNutritionTargets(IUnitOfWork uow, ICurrentUser currentUser, ITrainingDaysQuery trainingDays) : IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput>
{
    public async Task<GetNutritionTargetsOutput> Execute(GetNutritionTargetsInput input, CancellationToken ct = default)
    {
        var targets = await uow.Repo<INutritionTargetsRepository>().ForUser(currentUser.UserId, ct);
        if (input.Date is not { } date) return new GetNutritionTargetsOutput(targets?.Current.ToData());
        var on = await TrainingDayTargets.ForDays(uow, trainingDays, currentUser.UserId, targets, date, date, ct);
        var steps = await StepTargets.ForDays(uow, currentUser.UserId, date, date, ct);
        return new GetNutritionTargetsOutput(on(date), steps(date));
    }
}

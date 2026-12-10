using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="From">The client's date: the new targets apply from this day on; earlier days keep theirs.</param>
/// <param name="Edited">Your own values instead of the suggestion; null to take it as suggested.</param>
public sealed record AcceptCheckInInput(Guid CheckInId, DateOnly From, NutritionTargetsInput? Edited);

/// <summary>Targets typed in by hand.</summary>
public sealed record NutritionTargetsInput(int Kcal, int ProteinG, int CarbsG, int FatG);

public sealed record AcceptCheckInOutput(NutritionTargetsData Targets);

/// <summary>Takes a check-in's suggestion (or your edit of it) as your targets from today (#111).</summary>
public class AcceptCheckIn(IUnitOfWork uow, ICurrentUser currentUser, ITrainingDaysQuery trainingDays, TimeProvider time) : IUseCase<AcceptCheckInInput, AcceptCheckInOutput>
{
    public async Task<AcceptCheckInOutput> Execute(AcceptCheckInInput input, CancellationToken ct = default)
    {
        NutritionInput.Date(input.From);
        var checkIn = await AnswerableCheckIn.Load(uow, currentUser, input.CheckInId, ct);

        var (kcal, protein, carbs, fat) = input.Edited is { } e
            ? (e.Kcal, e.ProteinG, e.CarbsG, e.FatG)
            : (checkIn.Kcal, checkIn.ProteinG, checkIn.CarbsG, checkIn.FatG);
        if (!NutritionTargets.IsValid(kcal, protein, carbs, fat))
            throw new InvalidNutritionException(
                $"Targets need {NutritionTargets.MinKcal}–{NutritionTargets.MaxKcal} kcal and 0–{NutritionTargets.MaxGrams} g per macro.");

        var repo = uow.Repo<INutritionTargetsRepository>();
        var targets = await repo.ForUser(currentUser.UserId, ct);
        // The check-in is on the weekly average; the split is worked out again from how often you trained lately (#130).
        var goal = await uow.Repo<INutritionGoalRepository>().ForUser(currentUser.UserId, ct);
        var split = await TrainingDayTargets.SplitFor(uow, trainingDays, currentUser.UserId, goal, input.From, ct);
        if (targets is null)
            targets = NutritionTargets.Create(currentUser.UserId, input.From, kcal, protein, carbs, fat, split);
        else
            targets.Set(input.From, kcal, protein, carbs, fat, split);
        checkIn.Accept(time.GetUtcNow().UtcDateTime);

        await repo.Save(targets);
        await uow.Repo<ICheckInRepository>().Save(checkIn);
        await uow.Do(ct);
        return new AcceptCheckInOutput(targets.Current.ToData());
    }
}

/// <summary>Loads one of the current user's check-ins that still waits for an answer.</summary>
internal static class AnswerableCheckIn
{
    public static async Task<CheckIn> Load(IUnitOfWork uow, ICurrentUser currentUser, Guid id, CancellationToken ct)
    {
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
        CheckIns.EnsureOn(found.Value);

        var checkIn = await uow.Repo<ICheckInRepository>().ById(new CheckInId(id));
        if (!checkIn.HasValue || checkIn.Value.UserId != currentUser.UserId)
            throw new CheckInNotFoundException($"Check-in not found | Id: {id}");
        if (checkIn.Value.Status != CheckInStatus.Pending)
            throw new CheckInConflictException("This check-in was already answered.");
        return checkIn.Value;
    }
}

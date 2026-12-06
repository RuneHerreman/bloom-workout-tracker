using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="Goal">Lose, Maintain or Gain.</param>
/// <param name="RatePct">% of body weight per week; ignored when maintaining.</param>
/// <param name="Split">Balanced, LowFat or LowCarb.</param>
/// <param name="CheckInDay">Monday … Sunday.</param>
public sealed record SetNutritionGoalInput(string Goal, decimal RatePct, decimal ProteinPerKg, string Split, string CheckInDay);

public sealed record SetNutritionGoalOutput(NutritionGoalData Goal);

/// <summary>
/// Sets your weight goal and weekly check-in (#111). Height, age, sex and weight come from your profile and weigh-ins,
/// as in the macro calculator, so they aren't asked again.
/// </summary>
public class SetNutritionGoal(IUnitOfWork uow, ICurrentUser currentUser, TimeProvider time, ILogger<SetNutritionGoal> logger)
    : IUseCase<SetNutritionGoalInput, SetNutritionGoalOutput>
{
    public async Task<SetNutritionGoalOutput> Execute(SetNutritionGoalInput input, CancellationToken ct = default)
    {
        if (!Enum.TryParse<WeightGoal>(input.Goal, ignoreCase: true, out var goal)
            || !Enum.TryParse<MacroSplit>(input.Split, ignoreCase: true, out var split)
            || !Enum.TryParse<DayOfWeek>(input.CheckInDay, ignoreCase: true, out var day)
            || int.TryParse(input.Goal, out _) || int.TryParse(input.Split, out _) || int.TryParse(input.CheckInDay, out _))
            throw new InvalidNutritionException("Unknown goal, split or weekday.");
        var rate = goal == WeightGoal.Maintain ? 0 : input.RatePct;
        if (NutritionGoal.Problem(goal, rate, input.ProteinPerKg, split, day) is { } problem)
            throw new InvalidNutritionException(problem);

        var now = time.GetUtcNow().UtcDateTime;
        var repo = uow.Repo<INutritionGoalRepository>();
        var existing = await repo.ForUser(currentUser.UserId, ct);
        if (existing is null)
            existing = NutritionGoal.Create(currentUser.UserId, goal, rate, input.ProteinPerKg, split, day, now);
        else
            existing.Change(goal, rate, input.ProteinPerKg, split, day, now);
        await repo.Save(existing);
        await uow.Do(ct);

        logger.LogInformation("Nutrition goal set | User: {UserId} | Goal: {Goal}", currentUser.UserId, goal);
        return new SetNutritionGoalOutput(existing.ToData());
    }
}

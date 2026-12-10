using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct NutritionGoalId(Guid Value) : IEntityId;

public enum WeightGoal
{
    Lose,
    Maintain,
    Gain,
}

/// <summary>How the calories left after protein split between carbs and fat.</summary>
public enum MacroSplit
{
    Balanced,
    LowFat,
    LowCarb,
}

/// <summary>
/// What someone is aiming for with their weight (#111): lose, maintain or gain at a rate in % body weight per week,
/// protein in g/kg, how the rest splits between carbs and fat, and the weekday of the weekly check-in. One per user.
/// </summary>
public class NutritionGoal : AggregateRoot<NutritionGoalId>
{
    public const decimal MaxLoseRatePct = 1.5m;
    public const decimal MaxGainRatePct = 1m;
    public const decimal MinProteinPerKg = 1.2m;
    public const decimal MaxProteinPerKg = 3.2m;

    public UserId UserId { get; private set; }
    public WeightGoal Goal { get; private set; }
    /// <summary>% of body weight per week, never negative; <see cref="Goal"/> gives the direction. 0 when maintaining.</summary>
    public decimal RatePct { get; private set; }
    public decimal ProteinPerKg { get; private set; }
    public MacroSplit Split { get; private set; }
    public DayOfWeek CheckInDay { get; private set; }
    /// <summary>How many % more calories a training day gets than the average (#130); 0 = the same every day.</summary>
    public int TrainingShiftPct { get; private set; }
    /// <summary>When the goal itself (direction or rate) last changed: the next check-in may then move further.</summary>
    public DateTime GoalChangedAt { get; private set; }

    private NutritionGoal() { }

    private NutritionGoal(NutritionGoalId id, UserId userId) : base(id)
    {
        UserId = userId;
    }

    public static NutritionGoal Create(
        UserId userId, WeightGoal goal, decimal ratePct, decimal proteinPerKg, MacroSplit split, DayOfWeek checkInDay, DateTime now)
    {
        var g = new NutritionGoal(EntityId.New<NutritionGoalId>(), userId);
        g.Change(goal, ratePct, proteinPerKg, split, checkInDay, now);
        g.GoalChangedAt = now;
        return g;
    }

    public void Change(WeightGoal goal, decimal ratePct, decimal proteinPerKg, MacroSplit split, DayOfWeek checkInDay, DateTime now)
    {
        var rate = goal == WeightGoal.Maintain ? 0 : ratePct;
        if (goal != Goal || rate != RatePct) GoalChangedAt = now;
        Goal = goal;
        RatePct = rate;
        ProteinPerKg = proteinPerKg;
        Split = split;
        CheckInDay = checkInDay;
        ValidateState();
    }

    public void SetTrainingShift(int pct)
    {
        TrainingShiftPct = pct;
        ValidateState();
    }

    /// <summary>The planned change in % body weight per week: negative when losing.</summary>
    public decimal SignedRatePct => Goal switch
    {
        WeightGoal.Lose => -RatePct,
        WeightGoal.Gain => RatePct,
        _ => 0,
    };

    public static string? Problem(WeightGoal goal, decimal ratePct, decimal proteinPerKg, MacroSplit split, DayOfWeek checkInDay)
    {
        if (!Enum.IsDefined(goal) || !Enum.IsDefined(split) || !Enum.IsDefined(checkInDay)) return "Unknown goal, split or weekday.";
        if (goal == WeightGoal.Lose && ratePct is <= 0 or > MaxLoseRatePct) return $"Losing is more than 0 and at most {MaxLoseRatePct} % a week.";
        if (goal == WeightGoal.Gain && ratePct is <= 0 or > MaxGainRatePct) return $"Gaining is more than 0 and at most {MaxGainRatePct} % a week.";
        if (proteinPerKg is < MinProteinPerKg or > MaxProteinPerKg) return $"Protein is {MinProteinPerKg} to {MaxProteinPerKg} g per kg.";
        return null;
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        if (Problem(Goal, Goal == WeightGoal.Maintain ? 0 : RatePct, ProteinPerKg, Split, CheckInDay) is { } problem)
            throw new ArgumentException(problem);
        if (TrainingShiftPct is < 0 or > ValueObjects.TrainingSplit.MaxShiftPct)
            throw new ArgumentException($"The training-day shift is 0 to {ValueObjects.TrainingSplit.MaxShiftPct} %.");
    }
}

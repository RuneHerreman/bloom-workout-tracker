using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Domain.Users;

namespace Bloom.Application.Nutrition;

/// <summary>Days with more (or fewer) steps than your normal get more (or fewer) calories (#133).</summary>
internal static class StepTargets
{
    /// <summary>Each day's adjustment; always null with the setting (or what it needs) off, or without any step data.</summary>
    public static async Task<Func<DateOnly, StepAdjustmentData?>> ForDays(
        IUnitOfWork uow, UserId userId, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var found = await uow.Repo<IUserRepository>().ById(userId);
        if (!found.HasValue) return _ => null;
        var user = found.Value;
        var on = user.Preferences;
        if (!on.StepAdjustedTargets || !on.HealthDataModule || !on.ExpenditureEstimate || user.Weight is not { } weight) return _ => null;

        var activity = await uow.Repo<IDailyActivityRepository>().ForUser(userId, from.AddDays(-Expenditure.StepWindowDays), to, ct);
        // Several sources can report the same day; the highest count is the one that missed the least.
        var steps = activity.Where(a => a.Steps > 0).GroupBy(a => a.Date).ToDictionary(g => g.Key, g => g.Max(a => a.Steps!.Value));
        if (steps.Count == 0) return _ => null;

        return date => Expenditure.StepModifier(
            steps.TryGetValue(date, out var count) ? count : null,
            steps.Where(s => s.Key < date && s.Key >= date.AddDays(-Expenditure.StepWindowDays)).Select(s => s.Value),
            (double)weight);
    }
}

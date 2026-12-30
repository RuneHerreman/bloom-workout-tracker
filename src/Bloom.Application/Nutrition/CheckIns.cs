using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>Shared by the weekly job (<see cref="RunWeeklyCheckIns"/>) and "check in now" (<see cref="RunCheckIn"/>).</summary>
public static class CheckIns
{
    public static bool IsOn(User user) => user.Preferences is { NutritionModule: true, WeeklyCheckIn: true };

    /// <summary>Throws when the check-in is switched off for this user.</summary>
    internal static void EnsureOn(User user)
    {
        if (!IsOn(user)) throw new CheckInConflictException("The weekly check-in is switched off in your settings.");
    }

    /// <summary>
    /// This week's check-in for <paramref name="today"/>: created when there is none, worked out again when
    /// <paramref name="refresh"/> and it's still pending, otherwise left as it is. Saved, not committed.
    /// </summary>
    /// <returns>The check-in and whether it was created now; no check-in when the profile lacks what a suggestion needs.</returns>
    internal static async Task<(CheckIn? CheckIn, bool Created)> Prepare(
        IUnitOfWork uow, User user, NutritionGoal goal, DateOnly today, DateTime now, bool refresh, CancellationToken ct)
    {
        var repo = uow.Repo<ICheckInRepository>();
        var weekStart = CheckIn.WeekOf(today);
        var existing = await repo.ForWeek(user.Id, weekStart, ct);
        if (existing is not null && (!refresh || existing.Status != CheckInStatus.Pending))
            return (existing, false);

        if (await Suggest(uow, user, goal, today, weekStart, ct) is not { } suggestion) return (existing, false);
        if (existing is not null)
        {
            existing.Refresh(suggestion, now);
            await repo.Save(existing);
            return (existing, false);
        }

        var created = CheckIn.Create(user.Id, weekStart, now, suggestion);
        await repo.Save(created);
        return (created, true);
    }

    private static async Task<CheckInSuggestion?> Suggest(
        IUnitOfWork uow, User user, NutritionGoal goal, DateOnly today, DateOnly weekStart, CancellationToken ct)
    {
        var inputs = await ExpenditureSync.Load(uow, user, today, ct);
        if (inputs is not { Person: { } person, LatestKcal: { } burned }) return null;
        var targets = await uow.Repo<INutritionTargetsRepository>().ForUser(user.Id, ct);
        var last = await uow.Repo<ICheckInRepository>().LastBefore(user.Id, weekStart, ct);
        // The limit keeps a normal week steady; a goal set or changed since the last check-in moves freely.
        var limitApplies = last is not null && goal.GoalChangedAt <= last.CreatedAt;

        return CheckInMath.Suggest(new CheckInInputs(
            burned,
            person.WeightKg,
            Expenditure.Bmr(person),
            goal,
            targets?.On(today)?.Kcal,
            limitApplies));
    }
}

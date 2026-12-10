using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Goals;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Goals;

internal static class GoalAccess
{
    public static async Task<User> User(this IUnitOfWork uow, ICurrentUser currentUser)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        return user.HasValue ? user.Value : throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");
    }

    public static void EnsureGoalsOn(this User user)
    {
        if (!user.Preferences.GoalsModule) throw new GoalsModuleOffException("Goals are switched off in your settings.");
    }

    /// <summary>The current user's goal; someone else's is as good as missing.</summary>
    public static async Task<Goal> OwnGoal(this IUnitOfWork uow, ICurrentUser currentUser, Guid id)
    {
        (await uow.User(currentUser)).EnsureGoalsOn();
        var goal = await uow.Repo<IGoalRepository>().ById(EntityId.New<GoalId>(id));
        if (!goal.HasValue || goal.Value.UserId != currentUser.UserId) throw new GoalNotFoundException($"Goal not found | Id: {id}");
        return goal.Value;
    }

    /// <summary>What the domain refuses, as a 400 with its reason.</summary>
    public static T Checked<T>(Func<T> change)
    {
        try { return change(); }
        catch (ArgumentException e) { throw new InvalidGoalException(e.Message); }
    }

    /// <summary>The client's today can be a day off from UTC; anything further is a mistake.</summary>
    public static void EnsureToday(DateOnly today, TimeProvider time)
    {
        var utc = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        if (Math.Abs(today.DayNumber - utc.DayNumber) > 1) throw new InvalidGoalException("'today' must be today's date.");
    }
}

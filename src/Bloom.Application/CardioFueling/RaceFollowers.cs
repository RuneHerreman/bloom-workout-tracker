using Bloom.Application.Contracts.Ports;
using Bloom.Domain.CardioFueling.ValueObjects;
using Bloom.Domain.Goals;
using Bloom.Domain.Goals.ValueObjects;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.Users;

namespace Bloom.Application.CardioFueling;

/// <summary>What hangs on a race's date: the program aimed at it and the goal that program set.</summary>
internal static class RaceFollowers
{
    /// <param name="moved">The race as it is now; null when it's deleted. The goal then stays: the user may still want it.</param>
    public static async Task FollowRace(this IUnitOfWork uow, UserId userId, Race before, Race? moved, CancellationToken ct)
    {
        if (moved?.Date == before.Date) return;

        var programs = uow.Repo<ITrainingProgramRepository>();
        foreach (var program in (await programs.ForUser(userId, ct)).Where(p => p.RaceId == before.Id))
        {
            if (moved is null) program.LeaveRace();
            else program.FollowRace(moved.Date);
            await programs.Save(program);
        }

        if (moved is null) return;
        var goals = uow.Repo<IGoalRepository>();
        // A goal doesn't know its race: it's the one over the race's distance, due on race day.
        foreach (var goal in (await goals.ForUser(userId, ct)).Where(g =>
            g.Target.Kind == GoalKind.CardioTime && g.Target.DistanceKm == before.DistanceKm && g.Deadline == before.Date))
        {
            goal.FollowRace(moved.Date);
            await goals.Save(goal);
        }
    }
}

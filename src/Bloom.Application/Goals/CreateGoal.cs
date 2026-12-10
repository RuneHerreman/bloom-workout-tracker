using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Goals;
using Bloom.Domain.Goals.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Goals;

/// <param name="Kind">BodyWeight, BodyFat, Lift, CardioTime, Frequency or Distance.</param>
/// <param name="Target">In kg, %, seconds, sessions a week or km a month, by kind.</param>
/// <param name="Today">The client's date: the goal starts on it.</param>
public sealed record CreateGoalInput(
    string Kind, decimal Target, DateOnly Today, DateOnly? Deadline = null, Guid? ExerciseId = null, int? Reps = null, decimal? DistanceKm = null, int? Periods = null);

public sealed record CreateGoalOutput(Guid Id);

/// <summary>Sets a goal; where it starts from is taken from what's logged.</summary>
public class CreateGoal(IUnitOfWork uow, ICurrentUser currentUser, ITrainingSetsQuery setsQuery, TimeProvider time, ILogger<CreateGoal> logger)
    : IUseCase<CreateGoalInput, CreateGoalOutput>
{
    public const int MaxGoals = 50;
    /// <summary>A lift or time from longer ago doesn't say where someone is today.</summary>
    public const int RecentDays = 56;

    public async Task<CreateGoalOutput> Execute(CreateGoalInput input, CancellationToken ct = default)
    {
        GoalAccess.EnsureToday(input.Today, time);
        var user = await uow.User(currentUser);
        user.EnsureGoalsOn();
        if (!Enum.TryParse<GoalKind>(input.Kind, ignoreCase: true, out var kind) || int.TryParse(input.Kind, out _))
            throw new InvalidGoalException("Unknown kind of goal.");
        ExerciseId? exerciseId = input.ExerciseId is { } id ? EntityId.New<ExerciseId>(id) : null;
        var target = GoalAccess.Checked(() => GoalTarget.Create(kind, input.Target, exerciseId, input.Reps, input.DistanceKm, input.Periods));
        await CheckExercise(target, user.Id);

        var repo = uow.Repo<IGoalRepository>();
        if ((await repo.ForUser(user.Id, ct)).Count >= MaxGoals)
            throw new InvalidGoalException($"You can keep up to {MaxGoals} goals; delete one first.");

        var start = await StartValue(user, target, input.Today, ct);
        var goal = GoalAccess.Checked(() => Goal.Create(user.Id, target, input.Today, start, input.Deadline));
        await uow.Save<IGoalRepository>(goal);
        await uow.Do(ct);
        logger.LogInformation("Goal created | User: {UserId} | Kind: {Kind}", user.Id, kind);
        return new CreateGoalOutput(goal.Id.Value);
    }

    private async Task CheckExercise(GoalTarget target, UserId userId)
    {
        if (target.ExerciseId is not { } id) return;
        var exercise = await uow.Repo<IExerciseRepository>().ById(id);
        if (!exercise.HasValue || (exercise.Value.OwnerUserId is { } owner && owner != userId)) throw new ExerciseNotFoundException(id.Value);
        if (exercise.Value.Type == ExerciseType.Cardio != (target.Kind != GoalKind.Lift))
            throw new InvalidGoalException(target.Kind == GoalKind.Lift ? "Pick a strength exercise." : "Pick a cardio exercise.");
    }

    private async Task<decimal?> StartValue(User user, GoalTarget target, DateOnly today, CancellationToken ct)
    {
        if (target.IsPeriodic) return null;
        var points = (await GoalHistory.Load(uow, setsQuery, user, [target], today, ct)).Points(target);
        if (target.IsBody)
            return points.Count > 0 ? (decimal)points[^1].Value
                : throw new InvalidGoalException(target.Kind == GoalKind.BodyWeight ? "Log your weight first." : "Log your body fat first.");
        var recent = points.Where(p => p.Date > today.AddDays(-RecentDays)).Select(p => (decimal)p.Value).ToList();
        return recent.Count == 0 ? null : target.Kind == GoalKind.CardioTime ? recent.Min() : recent.Max();
    }
}

using System.ComponentModel;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Goals;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Users;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>The profile and the small switches around it: details, technique notes, leaderboard, a session's rating, a reached goal.</summary>
[McpServerToolType]
public sealed class ProfileTools
{
    [McpServerTool(Name = "get_profile", ReadOnly = true), Description(
        "The user's profile: name, username, weight (kg), height (cm), active days per week, birth date, sex, technique notes and whether they show on the leaderboard. What the user never filled in is null (or empty).")]
    public static async Task<UserData> Profile(IUseCase<GetCurrentUserInput, GetCurrentUserOutput> me, CancellationToken ct) =>
        (await me.Execute(new GetCurrentUserInput(), ct)).User;

    [McpServerTool(Name = "update_profile", Destructive = true, Idempotent = true), Description(
        "Change the profile; what is left out stays. The email address is changed in Bloom itself, not here.")]
    public static async Task<UserData> UpdateProfile(
        IUseCase<GetCurrentUserInput, GetCurrentUserOutput> me,
        IUseCase<UpdateUserInfoInput, UpdateUserInfoOutput> update,
        IUseCase<UpdateUserSexInput, UpdateUserSexOutput> setSex,
        string? username = null,
        string? firstName = null,
        string? lastName = null,
        [Description("Body weight in kg, as the profile has it (log_body_weight logs a weigh-in).")] decimal? weight = null,
        [Description("Height in cm.")] int? height = null,
        [Description("Days a week the user trains, 1 to 7.")] int? activeDays = null,
        [Description("yyyy-MM-dd.")] string? birthDate = null,
        [Description("Male or Female; 'none' clears it. Used for VO2 max norms and energy estimates.")] string? sex = null,
        CancellationToken ct = default)
    {
        var user = (await me.Execute(new GetCurrentUserInput(), ct)).User;
        if (username is not null || firstName is not null || lastName is not null || weight is not null
            || height is not null || activeDays is not null || birthDate is not null)
        {
            await update.Execute(new UpdateUserInfoInput(
                user.Email, username ?? user.Username, firstName ?? user.FirstName, lastName ?? user.LastName,
                weight ?? user.Weight, height ?? user.Height, activeDays ?? user.ActiveDays,
                McpArguments.OptionalDate(birthDate) ?? user.BirthDate), ct);
        }
        if (sex is not null)
        {
            var value = sex.Trim().ToLowerInvariant() switch
            {
                "male" => "Male",
                "female" => "Female",
                "none" or "" => null,
                _ => throw new McpException("Sex is Male, Female or none."),
            };
            await setSex.Execute(new UpdateUserSexInput(value), ct);
        }
        return (await me.Execute(new GetCurrentUserInput(), ct)).User;
    }

    [McpServerTool(Name = "set_technical_points", Destructive = true, Idempotent = true), Description(
        "Replace the technique notes on the dashboard's widget (cues to remember, one per line); empty clears them. Read them first with get_profile to add to them.")]
    public static async Task<ManageTools.McpDone> TechnicalPoints(
        IUseCase<UpdateTechnicalPointsInput, UpdateTechnicalPointsOutput> update,
        string notes,
        CancellationToken ct)
    {
        await update.Execute(new UpdateTechnicalPointsInput(string.IsNullOrWhiteSpace(notes) ? null : notes), ct);
        return new ManageTools.McpDone(string.IsNullOrWhiteSpace(notes) ? "Technique notes cleared." : "Technique notes saved.");
    }

    [McpServerTool(Name = "set_leaderboard_visibility", Idempotent = true), Description("Show or hide the user on the leaderboard.")]
    public static async Task<ManageTools.McpDone> Leaderboard(
        IUseCase<UpdateLeaderboardVisibilityInput, UpdateLeaderboardVisibilityOutput> update,
        bool show,
        CancellationToken ct)
    {
        await update.Execute(new UpdateLeaderboardVisibilityInput(show), ct);
        return new ManageTools.McpDone(show ? "Shown on the leaderboard." : "Hidden from the leaderboard.");
    }

    [McpServerTool(Name = "rate_workout", Idempotent = true), Description("Rate how hard a logged workout felt (session RPE, 0 to 10), or clear the rating by leaving it out.")]
    public static async Task<ManageTools.McpDone> Rate(
        IUseCase<RateLoggedWorkoutSessionInput> rate,
        [Description("The workout's id, from list_workouts.")] Guid workoutId,
        [Description("Foster CR-10, 0 to 10; left out clears it.")] int? sessionRpe = null,
        CancellationToken ct = default)
    {
        if (sessionRpe is < 0 or > 10) throw new McpException("Session RPE is 0 to 10.");
        await rate.Execute(new RateLoggedWorkoutSessionInput(workoutId, sessionRpe), ct);
        return new ManageTools.McpDone(sessionRpe is null ? "Rating cleared." : $"Rated {sessionRpe}.");
    }

    [McpServerTool(Name = "mark_goal_seen", Idempotent = true), Description("Say the user has seen that a goal is reached, so Bloom doesn't announce it again.")]
    public static async Task<ManageTools.McpDone> GoalSeen(
        IUseCase<MarkGoalSeenInput> seen,
        [Description("The goal's id, from get_goals.")] Guid goalId,
        CancellationToken ct)
    {
        await seen.Execute(new MarkGoalSeenInput(goalId), ct);
        return new ManageTools.McpDone("Marked as seen.");
    }
}

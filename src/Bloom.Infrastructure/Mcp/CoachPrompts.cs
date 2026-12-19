using System.ComponentModel;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>
/// Conversations worth starting in one click (#307). A prompt only tells the assistant which tools to use; the data
/// still comes through the tools, so modules that are off stay off.
/// </summary>
[McpServerPromptType]
public sealed class CoachPrompts
{
    /// <summary>The prompt that needs Nutrition, so it is hidden with the module.</summary>
    public const string MealPrompt = "meal_for_what_is_left";

    [McpServerPrompt(Name = "post_workout_debrief"), Description("Go through a workout that was just logged: what went well, what to adjust next time.")]
    public static string PostWorkoutDebrief(
        [Description("The workout's id; the latest one when left out.")] string? workoutId = null) =>
        (workoutId is null ? "Take my most recent workout (list_workouts, limit 1) and open it with get_workout. " : $"Open workout {workoutId} with get_workout. ") +
        "Compare each exercise with its history (get_exercise_history): new records, weights that went up or stalled, sets that look off. " +
        "Tell me what went well, what to change next session (weight, reps or rest) and whether my recovery data (get_health_metrics, if available) suggests anything. " +
        "Keep it short, and change nothing without asking.";

    [McpServerPrompt(Name = "sunday_review"), Description("Look back on the week: training, food, sleep and body, next to the week before.")]
    public static string SundayReview(
        [Description("Any day in the week to review, yyyy-MM-dd; this week when left out.")] string? week = null) =>
        $"Review my week{(week is null ? "" : $" containing {week}")} with get_weekly_summary. " +
        "Cover sessions and sets per muscle group, records, cardio, sleep and body weight against the week before, and my weekly goal. " +
        "Use get_body_metrics and get_food_day for the days where something stands out. " +
        "End with the two things most worth doing differently next week. Skip anything the tools say is turned off.";

    [McpServerPrompt(Name = "plan_my_week"), Description("Plan the coming training week around what I did lately and how recovered I am.")]
    public static string PlanMyWeek(
        [Description("How many sessions I can train, such as 4; suggest a number when left out.")] string? sessions = null,
        [Description("Anything that limits the week: travel, a sore knee, an event.")] string? constraints = null) =>
        "Plan my training for the coming week. Read bloom://today and get_weekly_summary for the last weeks, and list_workouts for what I trained when. " +
        (sessions is null ? "Suggest how many sessions fit. " : $"I can train {sessions} times. ") +
        (constraints is null ? "" : $"Keep in mind: {constraints}. ") +
        "Spread muscle groups so none is trained again before it recovered, follow my goals, and propose days with exercises, sets and starting weights from get_exercise_history. " +
        "Show the plan and wait for my yes before logging or changing anything.";

    [McpServerPrompt(Name = MealPrompt), Description("Suggest a meal that fits what is left of today's calories and macros.")]
    public static string MealForWhatIsLeft(
        [Description("Which meal, such as dinner or snack.")] string? meal = null,
        [Description("Foods to use up or to avoid.")] string? preferences = null) =>
        $"Work out what is left today: get_food_day for today's date, its totals against the targets. Suggest {meal ?? "my next meal"} that fits it, " +
        "starting with what I usually eat (search_my_foods) and rounding off with protein if I am short. " +
        (preferences is null ? "" : $"Preferences: {preferences}. ") +
        "Give grams and the macros, and ask before logging it with log_food.";
}

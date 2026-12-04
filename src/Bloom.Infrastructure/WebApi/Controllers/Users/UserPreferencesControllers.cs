using System.Text.Json.Serialization;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

// ── Response: every setting, grouped the way the settings page shows them ──

public sealed record PreferencesResponse(
    ModulePreferences Modules,
    FeedbackPreferences Feedback,
    PromptPreferences Prompts,
    LoggingAidPreferences LoggingAids,
    NotificationPreferences Notifications,
    PrivacyPreferences Privacy);

public sealed record ModulePreferences(bool Cardio, bool HealthData, bool Nutrition, bool TrainingScience, bool Goals, bool ProgressPhotos, bool Leaderboard);

public sealed record FeedbackPreferences(
    bool Insights,
    IReadOnlyList<InsightTopic> MutedInsightTopics,
    bool Predictions,
    bool PrCelebrations,
    bool ReadinessCard,
    bool LastSessionPlaceholders,
    bool AdjustedWeightSuggestions);

public sealed record PromptPreferences(
    PromptFrequency SessionRpe,
    PromptFrequency ReadinessCheckIn);

public sealed record LoggingAidPreferences(bool QuickLog, bool VoiceLogging);

public sealed record NotificationPreferences(bool WeeklyRecapEmail, bool MonthlyRecapEmail, bool YearInReviewEmail, bool GoalReached, bool ConnectionProblems);

public sealed record PrivacyPreferences(bool HideSensitiveNumbers, bool ShowOnLeaderboard);

// ── PATCH body: the same shape, everything optional; unknown settings are rejected ──

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdatePreferencesBody(
    ModulePatch? Modules = null,
    FeedbackPatch? Feedback = null,
    PromptPatch? Prompts = null,
    LoggingAidPatch? LoggingAids = null,
    NotificationPatch? Notifications = null,
    PrivacyPatch? Privacy = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ModulePatch(bool? Cardio = null, bool? HealthData = null, bool? Nutrition = null, bool? TrainingScience = null, bool? Goals = null, bool? ProgressPhotos = null, bool? Leaderboard = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record FeedbackPatch(
    bool? Insights = null,
    IReadOnlyList<InsightTopic>? MutedInsightTopics = null,
    bool? Predictions = null,
    bool? PrCelebrations = null,
    bool? ReadinessCard = null,
    bool? LastSessionPlaceholders = null,
    bool? AdjustedWeightSuggestions = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PromptPatch(
    PromptFrequency? SessionRpe = null,
    PromptFrequency? ReadinessCheckIn = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record LoggingAidPatch(bool? QuickLog = null, bool? VoiceLogging = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record NotificationPatch(bool? WeeklyRecapEmail = null, bool? MonthlyRecapEmail = null, bool? YearInReviewEmail = null, bool? GoalReached = null, bool? ConnectionProblems = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PrivacyPatch(bool? HideSensitiveNumbers = null, bool? ShowOnLeaderboard = null);

public sealed record GetUserPreferencesRequest(
    [FromServices] IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput> UseCase);

public sealed record UpdateUserPreferencesRequest(
    [FromBody] UpdatePreferencesBody Body,
    [FromServices] IUseCase<UpdateUserPreferencesInput, UpdateUserPreferencesOutput> UseCase);

public static class GetUserPreferencesController
{
    public static async Task<Ok<PreferencesResponse>> Invoke([AsParameters] GetUserPreferencesRequest request, CancellationToken ct)
    {
        var output = await request.UseCase.Execute(new GetUserPreferencesInput(), ct);
        return TypedResults.Ok(PreferencesMapping.ToResponse(output.Preferences, output.ShowOnLeaderboard));
    }
}

public static class UpdateUserPreferencesController
{
    public static async Task<Ok<PreferencesResponse>> Invoke([AsParameters] UpdateUserPreferencesRequest request, CancellationToken ct)
    {
        var b = request.Body;
        var changes = new PreferenceChanges
        {
            CardioModule = b.Modules?.Cardio,
            HealthDataModule = b.Modules?.HealthData,
            NutritionModule = b.Modules?.Nutrition,
            TrainingScienceModule = b.Modules?.TrainingScience,
            GoalsModule = b.Modules?.Goals,
            ProgressPhotosModule = b.Modules?.ProgressPhotos,
            LeaderboardModule = b.Modules?.Leaderboard,
            Insights = b.Feedback?.Insights,
            MutedInsightTopics = b.Feedback?.MutedInsightTopics,
            Predictions = b.Feedback?.Predictions,
            PrCelebrations = b.Feedback?.PrCelebrations,
            ReadinessCard = b.Feedback?.ReadinessCard,
            LastSessionPlaceholders = b.Feedback?.LastSessionPlaceholders,
            AdjustedWeightSuggestions = b.Feedback?.AdjustedWeightSuggestions,
            SessionRpePrompt = b.Prompts?.SessionRpe,
            ReadinessCheckIn = b.Prompts?.ReadinessCheckIn,
            QuickLog = b.LoggingAids?.QuickLog,
            VoiceLogging = b.LoggingAids?.VoiceLogging,
            WeeklyRecapEmail = b.Notifications?.WeeklyRecapEmail,
            MonthlyRecapEmail = b.Notifications?.MonthlyRecapEmail,
            YearInReviewEmail = b.Notifications?.YearInReviewEmail,
            GoalReachedNotification = b.Notifications?.GoalReached,
            ConnectionProblemNotification = b.Notifications?.ConnectionProblems,
            HideSensitiveNumbers = b.Privacy?.HideSensitiveNumbers,
        };
        var output = await request.UseCase.Execute(new UpdateUserPreferencesInput(changes, b.Privacy?.ShowOnLeaderboard), ct);
        return TypedResults.Ok(PreferencesMapping.ToResponse(output.Preferences, output.ShowOnLeaderboard));
    }
}

internal static class PreferencesMapping
{
    public static PreferencesResponse ToResponse(UserPreferences p, bool showOnLeaderboard) => new(
        new ModulePreferences(p.CardioModule, p.HealthDataModule, p.NutritionModule, p.TrainingScienceModule, p.GoalsModule, p.ProgressPhotosModule, p.LeaderboardModule),
        new FeedbackPreferences(p.Insights, p.MutedInsightTopics.OrderBy(t => t).ToList(), p.Predictions, p.PrCelebrations, p.ReadinessCard, p.LastSessionPlaceholders, p.AdjustedWeightSuggestions),
        new PromptPreferences(p.SessionRpePrompt, p.ReadinessCheckIn),
        new LoggingAidPreferences(p.QuickLog, p.VoiceLogging),
        new NotificationPreferences(p.WeeklyRecapEmail, p.MonthlyRecapEmail, p.YearInReviewEmail, p.GoalReachedNotification, p.ConnectionProblemNotification),
        new PrivacyPreferences(p.HideSensitiveNumbers, showOnLeaderboard));
}

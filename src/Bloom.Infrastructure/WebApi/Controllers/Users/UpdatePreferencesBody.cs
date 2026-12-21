using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

// ── PATCH body: the same shape, everything optional; unknown settings are rejected ──

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record UpdatePreferencesBody(
    ModulePatch? Modules = null,
    FeedbackPatch? Feedback = null,
    PromptPatch? Prompts = null,
    LoggingAidPatch? LoggingAids = null,
    NotificationPatch? Notifications = null,
    PrivacyPatch? Privacy = null,
    DashboardPatch? Dashboard = null);

/// <summary>A list given here replaces the stored one.</summary>
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record DashboardPatch(
    IReadOnlyList<DashboardCard>? HiddenCards = null,
    IReadOnlyList<DashboardCard>? PinnedCards = null,
    IReadOnlyList<DashboardRing>? Rings = null,
    DashboardTodayStyle? TodayStyle = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ModulePatch(bool? Cardio = null, bool? HealthData = null, bool? Nutrition = null, bool? TrainingScience = null, bool? Goals = null, bool? ProgressPhotos = null, bool? Leaderboard = null, bool? Programs = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record FeedbackPatch(
    bool? Insights = null,
    IReadOnlyList<InsightTopic>? MutedInsightTopics = null,
    bool? Predictions = null,
    bool? PrCelebrations = null,
    bool? ReadinessCard = null,
    bool? LastSessionPlaceholders = null,
    bool? AdjustedWeightSuggestions = null,
    bool? ExpenditureEstimate = null,
    bool? WeeklyCheckIn = null,
    bool? NutrientTargets = null,
    bool? TrainingDayTargets = null,
    bool? StepAdjustedTargets = null,
    bool? SubstituteHeartRate = null,
    bool? FoodSuggestions = null,
    bool? MealIdeas = null,
    bool? FillHeartRateGaps = null,
    bool? SetHeartRate = null,
    bool? Vo2MaxEstimate = null,
    bool? EnergyBalance = null,
    RecoverySpeed? RecoverySpeed = null,
    bool? SleepTiming = null,
    bool? UnusualNights = null,
    bool? ReadinessSwaps = null,
    bool? PeerComparison = null,
    bool? TemplateWeightSuggestions = null,
    bool? CardioFuel = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PromptPatch(
    PromptFrequency? SessionRpe = null,
    PromptFrequency? ReadinessCheckIn = null,
    bool? FuelRating = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record LoggingAidPatch(
    bool? QuickLog = null,
    bool? TrackDistance = null,
    bool? VoiceInput = null,
    bool? RecentFoodsFirst = null,
    bool? DescribeMeal = null,
    bool? DetailedNutrients = null,
    [property: Range(0, 23)] int? FoodTimelineFrom = null,
    [property: Range(0, 23)] int? FoodTimelineTo = null,
    [property: Range(0, 6)] int? MealsPerDay = null,
    [property: MaxLength(40)] string? FoodCountry = null,
    bool? WaterTracking = null,
    [property: Range(500, 6000)] int? WaterGoalMl = null,
    LoadStyle? LoadStyle = null,
    [property: Range(0, 40)] int? BackOffPercent = null,
    WarmUpSets? WarmUpSets = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record NotificationPatch(bool? WeeklyRecapEmail = null, bool? MonthlyRecapEmail = null, bool? YearInReviewEmail = null, bool? CheckInEmail = null, bool? GoalReached = null, bool? ConnectionProblems = null);

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PrivacyPatch(bool? HideSensitiveNumbers = null, bool? ShowOnLeaderboard = null);

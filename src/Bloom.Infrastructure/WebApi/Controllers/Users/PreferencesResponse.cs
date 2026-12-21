using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;

namespace Bloom.Infrastructure.WebApi.Controllers.Users;

// ── Response: every setting, grouped the way the settings page shows them ──

public sealed record PreferencesResponse(
    ModulePreferences Modules,
    FeedbackPreferences Feedback,
    PromptPreferences Prompts,
    LoggingAidPreferences LoggingAids,
    NotificationPreferences Notifications,
    PrivacyPreferences Privacy,
    DashboardPreferences Dashboard);

public sealed record ModulePreferences(bool Cardio, bool HealthData, bool Nutrition, bool TrainingScience, bool Goals, bool ProgressPhotos, bool Leaderboard, bool Programs);

public sealed record FeedbackPreferences(
    bool Insights,
    IReadOnlyList<InsightTopic> MutedInsightTopics,
    bool Predictions,
    bool PrCelebrations,
    bool ReadinessCard,
    bool LastSessionPlaceholders,
    bool AdjustedWeightSuggestions,
    bool ExpenditureEstimate,
    bool WeeklyCheckIn,
    bool NutrientTargets,
    bool TrainingDayTargets,
    bool SubstituteHeartRate,
    bool FoodSuggestions,
    bool MealIdeas,
    bool StepAdjustedTargets,
    bool FillHeartRateGaps,
    bool SetHeartRate,
    bool Vo2MaxEstimate,
    bool EnergyBalance,
    RecoverySpeed RecoverySpeed,
    bool SleepTiming,
    bool PeerComparison,
    bool TemplateWeightSuggestions,
    bool CardioFuel,
    bool UnusualNights,
    bool ReadinessSwaps);

public sealed record PromptPreferences(
    PromptFrequency SessionRpe,
    PromptFrequency ReadinessCheckIn,
    bool FuelRating);

public sealed record LoggingAidPreferences(bool QuickLog, bool VoiceInput, bool RecentFoodsFirst, bool DetailedNutrients, int FoodTimelineFrom, int FoodTimelineTo, int MealsPerDay, string FoodCountry, bool DescribeMeal, bool TrackDistance, bool WaterTracking, int WaterGoalMl,
    LoadStyle LoadStyle, int BackOffPercent, WarmUpSets WarmUpSets);

public sealed record NotificationPreferences(bool WeeklyRecapEmail, bool MonthlyRecapEmail, bool YearInReviewEmail, bool CheckInEmail, bool GoalReached, bool ConnectionProblems);

public sealed record PrivacyPreferences(bool HideSensitiveNumbers, bool ShowOnLeaderboard);

public sealed record DashboardPreferences(
    IReadOnlyList<DashboardCard> HiddenCards,
    IReadOnlyList<DashboardCard> PinnedCards,
    IReadOnlyList<DashboardRing> Rings,
    DashboardTodayStyle TodayStyle);

internal static class PreferencesMapping
{
    public static PreferencesResponse ToResponse(UserPreferences p, bool showOnLeaderboard) => new(
        new ModulePreferences(p.CardioModule, p.HealthDataModule, p.NutritionModule, p.TrainingScienceModule, p.GoalsModule, p.ProgressPhotosModule, p.LeaderboardModule, p.ProgramsModule),
        new FeedbackPreferences(p.Insights, p.MutedInsightTopics.OrderBy(t => t).ToList(), p.Predictions, p.PrCelebrations, p.ReadinessCard, p.LastSessionPlaceholders, p.AdjustedWeightSuggestions, p.ExpenditureEstimate, p.WeeklyCheckIn, p.NutrientTargets, p.TrainingDayTargets, p.SubstituteHeartRate, p.FoodSuggestions, p.MealIdeas, p.StepAdjustedTargets, p.FillHeartRateGaps, p.SetHeartRate, p.Vo2MaxEstimate, p.EnergyBalance, p.RecoverySpeed, p.SleepTiming, p.PeerComparison, p.TemplateWeightSuggestions, p.CardioFuel, p.UnusualNights, p.ReadinessSwaps),
        new PromptPreferences(p.SessionRpePrompt, p.ReadinessCheckIn, p.FuelRating),
        new LoggingAidPreferences(p.QuickLog, p.VoiceInput, p.RecentFoodsFirst, p.DetailedNutrients, p.FoodTimelineFrom, p.FoodTimelineTo, p.MealsPerDay, p.FoodCountry, p.DescribeMeal, p.TrackDistance, p.WaterTracking, p.WaterGoalMl, p.LoadStyle, p.BackOffPercent, p.WarmUpSets),
        new NotificationPreferences(p.WeeklyRecapEmail, p.MonthlyRecapEmail, p.YearInReviewEmail, p.CheckInEmail, p.GoalReachedNotification, p.ConnectionProblemNotification),
        new PrivacyPreferences(p.HideSensitiveNumbers, showOnLeaderboard),
        new DashboardPreferences(p.HiddenDashboardCards.OrderBy(c => c).ToList(), p.PinnedDashboardCards, p.DashboardRings, p.DashboardTodayStyle));
}

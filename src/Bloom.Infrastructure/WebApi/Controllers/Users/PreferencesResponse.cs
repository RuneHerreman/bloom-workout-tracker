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

public sealed record ModulePreferences(bool Cardio, bool HealthData, bool Nutrition, bool TrainingScience, bool Goals, bool ProgressPhotos, bool Leaderboard, bool Programs, bool EverydayActivity, bool SickDays);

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
    bool ReadinessSwaps,
    bool LastingChanges);

public sealed record PromptPreferences(
    PromptFrequency SessionRpe,
    PromptFrequency ReadinessCheckIn,
    bool AskAboutSickDays);

public sealed record LoggingAidPreferences(bool QuickLog, bool VoiceInput, bool RecentFoodsFirst, bool DetailedNutrients, int FoodTimelineFrom, int FoodTimelineTo, int MealsPerDay, IReadOnlyList<string> FoodCountries, bool DescribeMeal, bool TrackDistance, bool WaterTracking, int WaterGoalMl,
    LoadStyle LoadStyle, int BackOffPercent, WarmUpSets WarmUpSets, bool EverydayInLogbook);

public sealed record NotificationPreferences(bool WeeklyRecapEmail, bool MonthlyRecapEmail, bool YearInReviewEmail, bool CheckInEmail, bool GoalReached, bool ConnectionProblems);

public sealed record PrivacyPreferences(bool HideSensitiveNumbers, bool ShowOnLeaderboard);

public sealed record DashboardPreferences(
    IReadOnlyList<DashboardCard> HiddenCards,
    IReadOnlyList<DashboardCard> PinnedCards,
    IReadOnlyList<DashboardCard> CardOrder,
    IReadOnlyList<DashboardRing> Rings,
    DashboardTodayStyle TodayStyle);

internal static class PreferencesMapping
{
    public static PreferencesResponse ToResponse(UserPreferences p, bool showOnLeaderboard) => new(
        new ModulePreferences(p.CardioModule, p.HealthDataModule, p.NutritionModule, p.TrainingScienceModule, p.GoalsModule, p.ProgressPhotosModule, p.LeaderboardModule, p.ProgramsModule, p.EverydayActivityModule, p.SickDaysModule),
        new FeedbackPreferences(p.Insights, p.MutedInsightTopics.OrderBy(t => t).ToList(), p.Predictions, p.PrCelebrations, p.ReadinessCard, p.LastSessionPlaceholders, p.AdjustedWeightSuggestions, p.ExpenditureEstimate, p.WeeklyCheckIn, p.NutrientTargets, p.TrainingDayTargets, p.SubstituteHeartRate, p.FoodSuggestions, p.MealIdeas, p.StepAdjustedTargets, p.FillHeartRateGaps, p.SetHeartRate, p.Vo2MaxEstimate, p.EnergyBalance, p.RecoverySpeed, p.SleepTiming, p.PeerComparison, p.TemplateWeightSuggestions, p.CardioFuel, p.UnusualNights, p.ReadinessSwaps, p.LastingChanges),
        new PromptPreferences(p.SessionRpePrompt, p.ReadinessCheckIn, p.AskAboutSickDays),
        new LoggingAidPreferences(p.QuickLog, p.VoiceInput, p.RecentFoodsFirst, p.DetailedNutrients, p.FoodTimelineFrom, p.FoodTimelineTo, p.MealsPerDay, p.FoodCountries, p.DescribeMeal, p.TrackDistance, p.WaterTracking, p.WaterGoalMl, p.LoadStyle, p.BackOffPercent, p.WarmUpSets, p.EverydayInLogbook),
        new NotificationPreferences(p.WeeklyRecapEmail, p.MonthlyRecapEmail, p.YearInReviewEmail, p.CheckInEmail, p.GoalReachedNotification, p.ConnectionProblemNotification),
        new PrivacyPreferences(p.HideSensitiveNumbers, showOnLeaderboard),
        new DashboardPreferences(p.HiddenDashboardCards.OrderBy(c => c).ToList(), p.PinnedDashboardCards, p.DashboardCardOrder, p.DashboardRings, p.DashboardTodayStyle));
}

using System.Text.Json;
using System.Text.Json.Serialization;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Convertors;

/// <summary>
/// Stores <see cref="UserPreferences"/> as a JSON object of every setting. Reading goes through
/// <see cref="UserPreferences.Default"/>, so a setting added later (missing from old rows) gets its default.
/// </summary>
internal static class PreferencesJson
{
    private static readonly JsonSerializerOptions Options = new()
    {
        Converters = { new JsonStringEnumConverter() },
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public static string Serialize(UserPreferences p) => JsonSerializer.Serialize(new PreferenceChanges
    {
        CardioModule = p.CardioModule,
        HealthDataModule = p.HealthDataModule,
        NutritionModule = p.NutritionModule,
        TrainingScienceModule = p.TrainingScienceModule,
        GoalsModule = p.GoalsModule,
        ProgressPhotosModule = p.ProgressPhotosModule,
        LeaderboardModule = p.LeaderboardModule,
        ProgramsModule = p.ProgramsModule,
        Insights = p.Insights,
        MutedInsightTopics = p.MutedInsightTopics.OrderBy(t => t).ToList(),
        Predictions = p.Predictions,
        PrCelebrations = p.PrCelebrations,
        ReadinessCard = p.ReadinessCard,
        LastSessionPlaceholders = p.LastSessionPlaceholders,
        AdjustedWeightSuggestions = p.AdjustedWeightSuggestions,
        ExpenditureEstimate = p.ExpenditureEstimate,
        EnergyBalance = p.EnergyBalance,
        WeeklyCheckIn = p.WeeklyCheckIn,
        TrainingDayTargets = p.TrainingDayTargets,
        StepAdjustedTargets = p.StepAdjustedTargets,
        SubstituteHeartRate = p.SubstituteHeartRate,
        FillHeartRateGaps = p.FillHeartRateGaps,
        SetHeartRate = p.SetHeartRate,
        NutrientTargets = p.NutrientTargets,
        SessionRpePrompt = p.SessionRpePrompt,
        ReadinessCheckIn = p.ReadinessCheckIn,
        FuelRating = p.FuelRating,
        QuickLog = p.QuickLog,
        TrackDistance = p.TrackDistance,
        VoiceInput = p.VoiceInput,
        RecentFoodsFirst = p.RecentFoodsFirst,
        DescribeMeal = p.DescribeMeal,
        DetailedNutrients = p.DetailedNutrients,
        FoodTimelineFrom = p.FoodTimelineFrom,
        FoodTimelineTo = p.FoodTimelineTo,
        MealsPerDay = p.MealsPerDay,
        FoodCountry = p.FoodCountry,
        WaterTracking = p.WaterTracking,
        WaterGoalMl = p.WaterGoalMl,
        LoadStyle = p.LoadStyle,
        BackOffPercent = p.BackOffPercent,
        WarmUpSets = p.WarmUpSets,
        ExerciseWeightSteps = p.ExerciseWeightSteps.OrderBy(s => s.Key).ToDictionary(s => s.Key, s => s.Value),
        TemplateWeightSuggestions = p.TemplateWeightSuggestions,
        FoodSuggestions = p.FoodSuggestions,
        CardioFuel = p.CardioFuel,
        MealIdeas = p.MealIdeas,
        Vo2MaxEstimate = p.Vo2MaxEstimate,
        RecoverySpeed = p.RecoverySpeed,
        SleepTiming = p.SleepTiming,
        UnusualNights = p.UnusualNights,
        ReadinessSwaps = p.ReadinessSwaps,
        PeerComparison = p.PeerComparison,
        WeeklyRecapEmail = p.WeeklyRecapEmail,
        MonthlyRecapEmail = p.MonthlyRecapEmail,
        YearInReviewEmail = p.YearInReviewEmail,
        CheckInEmail = p.CheckInEmail,
        GoalReachedNotification = p.GoalReachedNotification,
        ConnectionProblemNotification = p.ConnectionProblemNotification,
        HideSensitiveNumbers = p.HideSensitiveNumbers,
        HiddenDashboardCards = p.HiddenDashboardCards.OrderBy(c => c).ToList(),
        PinnedDashboardCards = p.PinnedDashboardCards.ToList(),
        DashboardRings = p.DashboardRings.ToList(),
        DashboardTodayStyle = p.DashboardTodayStyle,
    }, Options);

    public static UserPreferences Deserialize(string json)
    {
        var changes = JsonSerializer.Deserialize<PreferenceChanges>(json, Options);
        return changes is null ? UserPreferences.Default : UserPreferences.Default.Apply(changes);
    }

    public static readonly ValueConverter<UserPreferences, string> Converter = new(p => Serialize(p), s => Deserialize(s));

    public static readonly ValueComparer<UserPreferences> Comparer = new(
        (a, b) => a != null && b != null && Serialize(a) == Serialize(b),
        p => Serialize(p).GetHashCode(StringComparison.Ordinal),
        p => Deserialize(Serialize(p)));
}

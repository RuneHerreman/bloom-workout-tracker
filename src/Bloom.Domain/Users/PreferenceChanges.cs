using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Domain.Users;

/// <summary>
/// A partial update of <see cref="UserPreferences"/>: every setting that is null stays as it is.
/// </summary>
public sealed record PreferenceChanges
{
    public bool? CardioModule { get; init; }
    public bool? HealthDataModule { get; init; }
    public bool? NutritionModule { get; init; }
    public bool? TrainingScienceModule { get; init; }
    public bool? GoalsModule { get; init; }
    public bool? ProgressPhotosModule { get; init; }
    public bool? LeaderboardModule { get; init; }
    public bool? ProgramsModule { get; init; }
    public bool? EverydayActivityModule { get; init; }
    public bool? SickDaysModule { get; init; }
    public bool? Insights { get; init; }
    public IReadOnlyList<InsightTopic>? MutedInsightTopics { get; init; }
    public bool? Predictions { get; init; }
    public bool? PrCelebrations { get; init; }
    public bool? ReadinessCard { get; init; }
    public bool? LastSessionPlaceholders { get; init; }
    public bool? AdjustedWeightSuggestions { get; init; }
    public bool? ExpenditureEstimate { get; init; }
    public bool? EnergyBalance { get; init; }
    public bool? WeeklyCheckIn { get; init; }
    public bool? NutrientTargets { get; init; }
    public bool? SubstituteHeartRate { get; init; }
    public bool? FillHeartRateGaps { get; init; }
    public bool? SetHeartRate { get; init; }
    public bool? TrainingDayTargets { get; init; }
    public bool? StepAdjustedTargets { get; init; }
    public PromptFrequency? SessionRpePrompt { get; init; }
    public PromptFrequency? ReadinessCheckIn { get; init; }
    public bool? AskAboutSickDays { get; init; }
    public bool? QuickLog { get; init; }
    public bool? TrackDistance { get; init; }
    public bool? VoiceInput { get; init; }
    public bool? EverydayInLogbook { get; init; }
    public bool? RecentFoodsFirst { get; init; }
    public bool? DescribeMeal { get; init; }
    public bool? DetailedNutrients { get; init; }
    public int? FoodTimelineFrom { get; init; }
    public int? FoodTimelineTo { get; init; }
    public int? MealsPerDay { get; init; }
    public IReadOnlyList<string>? FoodCountries { get; init; }
    public bool? WaterTracking { get; init; }
    public int? WaterGoalMl { get; init; }
    public Bloom.Domain.WorkoutTemplates.LoadStyle? LoadStyle { get; init; }
    public int? BackOffPercent { get; init; }
    /// <summary>Replaces the whole map.</summary>
    public IReadOnlyDictionary<Guid, double>? ExerciseWeightSteps { get; init; }
    public WarmUpSets? WarmUpSets { get; init; }
    public bool? TemplateWeightSuggestions { get; init; }
    public bool? FoodSuggestions { get; init; }
    public bool? CardioFuel { get; init; }
    public bool? Vo2MaxEstimate { get; init; }
    public RecoverySpeed? RecoverySpeed { get; init; }
    public bool? SleepTiming { get; init; }
    public bool? UnusualNights { get; init; }
    public bool? LastingChanges { get; init; }
    public bool? ReadinessSwaps { get; init; }
    public bool? PeerComparison { get; init; }
    public bool? MealIdeas { get; init; }
    public bool? WeeklyRecapEmail { get; init; }
    public bool? MonthlyRecapEmail { get; init; }
    public bool? YearInReviewEmail { get; init; }
    public bool? CheckInEmail { get; init; }
    public bool? GoalReachedNotification { get; init; }
    public bool? ConnectionProblemNotification { get; init; }
    public bool? HideSensitiveNumbers { get; init; }
    public IReadOnlyList<DashboardCard>? HiddenDashboardCards { get; init; }
    public IReadOnlyList<DashboardCard>? PinnedDashboardCards { get; init; }
    public IReadOnlyList<DashboardCard>? DashboardCardOrder { get; init; }
    public IReadOnlyList<DashboardRing>? DashboardRings { get; init; }
    public DashboardTodayStyle? DashboardTodayStyle { get; init; }
}

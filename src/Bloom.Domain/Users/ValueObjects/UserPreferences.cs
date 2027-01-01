using Bloom.Domain.Shared;
using Bloom.Domain.WorkoutTemplates;

namespace Bloom.Domain.Users.ValueObjects;

/// <summary>How often Bloom asks a question at the end or start of a session.</summary>
public enum PromptFrequency
{
    Always,
    TemplateSessionsOnly,
    Never,
}

/// <summary>Topics the insight engine can talk about; each can be muted on its own.</summary>
public enum InsightTopic
{
    Sleep,
    Hrv,
    CheckIn,
    Weather,
    Load,
    Nutrition,
    Readiness,
    /// <summary>Steps and movement outside training.</summary>
    Movement,
}

/// <summary>A card the dashboard can show. Its section (training, nutrition, body and recovery) follows from it.</summary>
public enum DashboardCard
{
    UpNext,
    Workouts,
    Volume,
    Records,
    WeekStreak,
    EstimatedOneRepMax,
    Effort,
    TrainingDays,
    FoodLogging,
    WeighIns,
    Calories,
    Protein,
    Carbs,
    Fat,
    Expenditure,
    EnergyBalance,
    ProteinPerKg,
    WeightTrend,
    Sleep,
    Steps,
    RestingHeartRate,
    Hrv,
    YearCalendar,
    TechniqueNotes,
    RecentWorkouts,
    KeyLifts,
    TrainingFocus,
    Goals,
    NextRace,
}

/// <summary>A ring on the dashboard's Today card.</summary>
public enum DashboardRing
{
    Calories,
    Training,
    Protein,
    Sleep,
    Steps,
}

/// <summary>How fast this user says they recover: shifts every muscle's recovery window (#299).</summary>
public enum RecoverySpeed
{
    Faster,
    Normal,
    Slower,
}

/// <summary>Warm-up sets in a suggested session plan.</summary>
public enum WarmUpSets
{
    /// <summary>Barbell lifts get a ramp from the empty bar, unless the template has its own warm-up sets.</summary>
    Auto,
    /// <summary>Only the warm-up sets the template has.</summary>
    TemplateOnly,
    /// <summary>No warm-up sets.</summary>
    Off,
}

/// <summary>How the Today card shows its numbers.</summary>
public enum DashboardTodayStyle
{
    Rings,
    Bars,
}

/// <summary>
/// What Bloom shows and tells this user. Three levels: modules (whole features),
/// feedback (annotations, suggestions, prompts) and notifications (emails).
/// Turning something off hides it and stops background work for it; it never deletes data.
/// Every setting has its default here and nowhere else.
/// </summary>
public record UserPreferences : ValueObject
{
    // ── Modules ──
    public bool CardioModule { get; init; } = true;
    public bool HealthDataModule { get; init; } = true;
    public bool NutritionModule { get; init; } = true;
    public bool TrainingScienceModule { get; init; } = true;
    public bool GoalsModule { get; init; } = true;
    public bool ProgressPhotosModule { get; init; } = true;
    public bool LeaderboardModule { get; init; } = true;
    /// <summary>Templates planned over the week, with progression and deloads (#156).</summary>
    public bool ProgramsModule { get; init; } = true;
    /// <summary>Logs can be everyday activity instead of a workout, by hand or by a rule per connected app (#392). Off: no rule runs; tags stay.</summary>
    public bool EverydayActivityModule { get; init; } = true;
    /// <summary>Sick days can be marked, and change what counts (#395). Off: they are hidden and every number is as if there were none.</summary>
    public bool SickDaysModule { get; init; } = true;

    // ── Feedback ──
    public bool Insights { get; init; } = true;
    public IReadOnlySet<InsightTopic> MutedInsightTopics { get; init; } = new HashSet<InsightTopic>();
    public bool Predictions { get; init; } = true;
    public bool PrCelebrations { get; init; } = true;
    public bool ReadinessCard { get; init; } = true;
    public bool LastSessionPlaceholders { get; init; } = true;
    public bool AdjustedWeightSuggestions { get; init; }
    /// <summary>The template page shows the suggested weight of every set (needs weight suggestions). Opt-in.</summary>
    public bool TemplateWeightSuggestions { get; init; }
    /// <summary>Bloom estimates what you burn from your intake and weight trend (#110).</summary>
    public bool ExpenditureEstimate { get; init; } = true;
    /// <summary>Burn, intake and balance per day and week (#260).</summary>
    public bool EnergyBalance { get; init; } = true;
    /// <summary>A weekly check-in suggests new calorie and macro targets from your expenditure and goal (#111).</summary>
    public bool WeeklyCheckIn { get; init; } = true;
    /// <summary>Each nutrient gets a goal or limit (reference values or your own) in the nutrient breakdown.</summary>
    public bool NutrientTargets { get; init; } = true;
    /// <summary>With "more on training days" in your goal, days show training or rest targets instead of the average (#130).</summary>
    public bool TrainingDayTargets { get; init; } = true;
    /// <summary>A day with more steps than your normal gets more calories, a quieter one fewer (#133). Needs the health data module and the expenditure estimate.</summary>
    public bool StepAdjustedTargets { get; init; }
    /// <summary>Activities with a route but no heart rate borrow it from Google Health, marked as such (#186). Takes effect only while the health data module is on.</summary>
    public bool SubstituteHeartRate { get; init; } = true;
    /// <summary>Gaps in an activity's own heart rate are filled from the stored heart-rate samples (opt-in; each activity can turn it off).</summary>
    public bool FillHeartRateGaps { get; init; }
    /// <summary>A workout with a recording shows a heart-rate peak per set, matched to the peaks in its trace (opt-in).</summary>
    public bool SetHeartRate { get; init; }
    /// <summary>Bloom suggests what to eat next: the meals left today and what each can hold (#179).</summary>
    public bool FoodSuggestions { get; init; } = true;
    /// <summary>Common meals from public eating data among the suggestions (#183).</summary>
    public bool MealIdeas { get; init; } = true;
    /// <summary>Without a watch value, VO2 max is estimated from your best run efforts (#211). Needs the cardio module.</summary>
    public bool Vo2MaxEstimate { get; init; } = true;
    /// <summary>How fast your muscles recover: Faster shortens every recovery window by 25%, Slower lengthens it by 25% (#299).</summary>
    public RecoverySpeed RecoverySpeed { get; init; } = RecoverySpeed.Normal;
    /// <summary>How regular your sleep is and how far free days drift from workdays (#323). Needs the health data module.</summary>
    public bool SleepTiming { get; init; } = true;
    /// <summary>Says when overnight signals are unusual two nights in a row (#324). Opt-in, needs the health data module.</summary>
    public bool UnusualNights { get; init; }
    /// <summary>Marks on a graph where a health number moved and stayed there (#397). Needs the health data module.</summary>
    public bool LastingChanges { get; init; } = true;
    /// <summary>On a low-readiness day with a hard cardio session planned, suggests an easy swap; you decide (#352).</summary>
    public bool ReadinessSwaps { get; init; } = true;
    /// <summary>Where your numbers sit against people of your age and sex, from published reference tables. Opt-in: not everyone wants to compare.</summary>
    public bool PeerComparison { get; init; }

    /// <summary>The Cardio fuel tool: race-day plans and carb suggestions for long sessions (#341). Needs the cardio and nutrition modules.</summary>
    public bool CardioFuel { get; init; } = true;

    // ── Prompts ──
    public PromptFrequency SessionRpePrompt { get; init; } = PromptFrequency.Always;
    public PromptFrequency ReadinessCheckIn { get; init; } = PromptFrequency.Never;
    /// <summary>After unusual nights, asks whether to mark sick days (#395). Opt-in, needs <see cref="UnusualNights"/>.</summary>
    public bool AskAboutSickDays { get; init; }

    // ── Logging aids ──
    /// <summary>"Describe what you ate" on Add food fills the plate from a typed line (#135).</summary>
    public bool DescribeMeal { get; init; }
    public bool QuickLog { get; init; } = true;
    /// <summary>A cardio exercise with a GPS track takes the track's distance instead of the typed one (its one cardio set).</summary>
    public bool TrackDistance { get; init; } = true;
    public bool VoiceInput { get; init; } = true;
    /// <summary>The logbook opens with everyday activity shown between the workouts (#392). Opt-in; its filter still switches it per visit.</summary>
    public bool EverydayInLogbook { get; init; }
    /// <summary>The add-food sheet opens on the foods you logged lately, with last time's amount.</summary>
    public bool RecentFoodsFirst { get; init; } = true;
    /// <summary>Food forms offer every nutrient (vitamins, minerals, the breakdowns), not only energy and macros.</summary>
    public bool DetailedNutrients { get; init; } = true;
    /// <summary>The food timeline shows every hour from this one (0-23)...</summary>
    public int FoodTimelineFrom { get; init; } = 6;
    /// <summary>...to this one; hours outside it only show when something was eaten then.</summary>
    public int FoodTimelineTo { get; init; } = 23;
    /// <summary>Meals a day for "meals left": 0 learns it from your log, 2-6 fixes it.</summary>
    public int MealsPerDay { get; init; }
    /// <summary>The countries whose products come first in food search, as Open Food Facts tags ("en:france"); empty = the server's default.</summary>
    public IReadOnlyList<string> FoodCountries { get; init; } = [];

    /// <summary>Water on the food page: what you drank today against your goal.</summary>
    public bool WaterTracking { get; init; } = true;
    public int WaterGoalMl { get; init; } = 2000;

    /// <summary>How working sets are loaded when an exercise doesn't say: a top set and lighter back-offs, or the same RIR every set.</summary>
    public LoadStyle LoadStyle { get; init; } = LoadStyle.TopSetBackOff;
    /// <summary>How much lighter back-off sets are than the top set, in percent, when an exercise doesn't say.</summary>
    public int BackOffPercent { get; init; } = 10;
    public WarmUpSets WarmUpSets { get; init; } = WarmUpSets.Auto;
    /// <summary>The weight step chosen per exercise (#340); an exercise that isn't here learns it from the logs.</summary>
    public IReadOnlyDictionary<Guid, double> ExerciseWeightSteps { get; init; } = new Dictionary<Guid, double>();

    // ── Notifications ──
    public bool WeeklyRecapEmail { get; init; }
    public bool MonthlyRecapEmail { get; init; }
    public bool YearInReviewEmail { get; init; }
    /// <summary>"Your weekly check-in is ready" (#111).</summary>
    public bool CheckInEmail { get; init; }
    public bool GoalReachedNotification { get; init; } = true;
    public bool ConnectionProblemNotification { get; init; }

    // ── Privacy ──
    /// <summary>Hide body weight, body fat and calories on overview screens and recaps; they're still tracked.</summary>
    public bool HideSensitiveNumbers { get; init; }

    // ── Dashboard ──
    /// <summary>Cards switched off on the dashboard. Key lifts and training focus start off: a calm dashboard first.</summary>
    public IReadOnlySet<DashboardCard> HiddenDashboardCards { get; init; } = new HashSet<DashboardCard> { DashboardCard.KeyLifts, DashboardCard.TrainingFocus };
    /// <summary>Cards pinned to the top of the dashboard, in this order.</summary>
    public IReadOnlyList<DashboardCard> PinnedDashboardCards { get; init; } = [];
    /// <summary>The order of the cards inside their sections; a card that isn't in it keeps its usual place.</summary>
    public IReadOnlyList<DashboardCard> DashboardCardOrder { get; init; } = [];
    /// <summary>The Today card's rings, in order: at least one, each once.</summary>
    public IReadOnlyList<DashboardRing> DashboardRings { get; init; } = [DashboardRing.Calories, DashboardRing.Training, DashboardRing.Sleep];
    public DashboardTodayStyle DashboardTodayStyle { get; init; } = DashboardTodayStyle.Rings;

    private UserPreferences() { }

    /// <summary>The settings a new account starts with.</summary>
    public static UserPreferences Default { get; } = new();

    /// <summary>Applies the settings that are present in <paramref name="changes"/>; the rest stay as they are.</summary>
    public UserPreferences Apply(PreferenceChanges changes)
    {
        foreach (var topic in changes.MutedInsightTopics ?? [])
            Asserts.EnsureTrue(Enum.IsDefined(topic));
        if (changes.SessionRpePrompt is { } rpe) Asserts.EnsureTrue(Enum.IsDefined(rpe));
        if (changes.ReadinessCheckIn is { } checkIn) Asserts.EnsureTrue(Enum.IsDefined(checkIn));
        var from = changes.FoodTimelineFrom ?? FoodTimelineFrom;
        var to = changes.FoodTimelineTo ?? FoodTimelineTo;
        Asserts.EnsureTrue(from is >= 0 and <= 23 && to is >= 0 and <= 23 && from < to);
        if (changes.FoodCountries is { } countries)
            Asserts.EnsureTrue(countries.Count <= Bloom.Domain.Nutrition.FoodRegions.MaxPicked && countries.All(Bloom.Domain.Nutrition.FoodRegions.IsKnown));
        if (changes.MealsPerDay is { } meals) Asserts.EnsureTrue(meals == 0 || meals is >= 2 and <= 6);
        if (changes.WaterGoalMl is { } water) Asserts.EnsureTrue(water is >= 500 and <= 6000);
        foreach (var card in (changes.HiddenDashboardCards ?? []).Concat(changes.PinnedDashboardCards ?? []).Concat(changes.DashboardCardOrder ?? []))
            Asserts.EnsureTrue(Enum.IsDefined(card));
        if (changes.DashboardRings is { } rings)
            Asserts.EnsureTrue(rings.Count >= 1 && rings.Distinct().Count() == rings.Count && rings.All(Enum.IsDefined));
        if (changes.RecoverySpeed is { } speed) Asserts.EnsureTrue(Enum.IsDefined(speed));
        if (changes.DashboardTodayStyle is { } style) Asserts.EnsureTrue(Enum.IsDefined(style));
        if (changes.LoadStyle is { } load) Asserts.EnsureTrue(Enum.IsDefined(load));
        if (changes.WarmUpSets is { } warmUps) Asserts.EnsureTrue(Enum.IsDefined(warmUps));
        if (changes.ExerciseWeightSteps is { } steps) Asserts.EnsureTrue(steps.Values.All(ValueObjects.ExerciseWeightSteps.IsKnown));
        if (changes.BackOffPercent is { } backOff) Asserts.EnsureTrue(backOff is >= 0 and <= TemplateExercise.MaxBackOffPercent);

        return this with
        {
            CardioModule = changes.CardioModule ?? CardioModule,
            HealthDataModule = changes.HealthDataModule ?? HealthDataModule,
            NutritionModule = changes.NutritionModule ?? NutritionModule,
            TrainingScienceModule = changes.TrainingScienceModule ?? TrainingScienceModule,
            GoalsModule = changes.GoalsModule ?? GoalsModule,
            ProgressPhotosModule = changes.ProgressPhotosModule ?? ProgressPhotosModule,
            LeaderboardModule = changes.LeaderboardModule ?? LeaderboardModule,
            ProgramsModule = changes.ProgramsModule ?? ProgramsModule,
            EverydayActivityModule = changes.EverydayActivityModule ?? EverydayActivityModule,
            SickDaysModule = changes.SickDaysModule ?? SickDaysModule,
            Insights = changes.Insights ?? Insights,
            MutedInsightTopics = changes.MutedInsightTopics is { } muted ? muted.ToHashSet() : MutedInsightTopics,
            Predictions = changes.Predictions ?? Predictions,
            PrCelebrations = changes.PrCelebrations ?? PrCelebrations,
            ReadinessCard = changes.ReadinessCard ?? ReadinessCard,
            LastSessionPlaceholders = changes.LastSessionPlaceholders ?? LastSessionPlaceholders,
            AdjustedWeightSuggestions = changes.AdjustedWeightSuggestions ?? AdjustedWeightSuggestions,
            TemplateWeightSuggestions = changes.TemplateWeightSuggestions ?? TemplateWeightSuggestions,
            ExpenditureEstimate = changes.ExpenditureEstimate ?? ExpenditureEstimate,
            EnergyBalance = changes.EnergyBalance ?? EnergyBalance,
            WeeklyCheckIn = changes.WeeklyCheckIn ?? WeeklyCheckIn,
            TrainingDayTargets = changes.TrainingDayTargets ?? TrainingDayTargets,
            StepAdjustedTargets = changes.StepAdjustedTargets ?? StepAdjustedTargets,
            NutrientTargets = changes.NutrientTargets ?? NutrientTargets,
            SubstituteHeartRate = changes.SubstituteHeartRate ?? SubstituteHeartRate,
            FillHeartRateGaps = changes.FillHeartRateGaps ?? FillHeartRateGaps,
            SetHeartRate = changes.SetHeartRate ?? SetHeartRate,
            FoodSuggestions = changes.FoodSuggestions ?? FoodSuggestions,
            MealIdeas = changes.MealIdeas ?? MealIdeas,
            Vo2MaxEstimate = changes.Vo2MaxEstimate ?? Vo2MaxEstimate,
            RecoverySpeed = changes.RecoverySpeed ?? RecoverySpeed,
            SleepTiming = changes.SleepTiming ?? SleepTiming,
            UnusualNights = changes.UnusualNights ?? UnusualNights,
            LastingChanges = changes.LastingChanges ?? LastingChanges,
            ReadinessSwaps = changes.ReadinessSwaps ?? ReadinessSwaps,
            PeerComparison = changes.PeerComparison ?? PeerComparison,
            CardioFuel = changes.CardioFuel ?? CardioFuel,
            SessionRpePrompt = changes.SessionRpePrompt ?? SessionRpePrompt,
            ReadinessCheckIn = changes.ReadinessCheckIn ?? ReadinessCheckIn,
            AskAboutSickDays = changes.AskAboutSickDays ?? AskAboutSickDays,
            DescribeMeal = changes.DescribeMeal ?? DescribeMeal,
            QuickLog = changes.QuickLog ?? QuickLog,
            TrackDistance = changes.TrackDistance ?? TrackDistance,
            VoiceInput = changes.VoiceInput ?? VoiceInput,
            EverydayInLogbook = changes.EverydayInLogbook ?? EverydayInLogbook,
            RecentFoodsFirst = changes.RecentFoodsFirst ?? RecentFoodsFirst,
            DetailedNutrients = changes.DetailedNutrients ?? DetailedNutrients,
            FoodTimelineFrom = from,
            FoodTimelineTo = to,
            MealsPerDay = changes.MealsPerDay ?? MealsPerDay,
            FoodCountries = changes.FoodCountries is { } picked ? picked.Distinct().ToList() : FoodCountries,
            WaterTracking = changes.WaterTracking ?? WaterTracking,
            WaterGoalMl = changes.WaterGoalMl ?? WaterGoalMl,
            LoadStyle = changes.LoadStyle ?? LoadStyle,
            BackOffPercent = changes.BackOffPercent ?? BackOffPercent,
            WarmUpSets = changes.WarmUpSets ?? WarmUpSets,
            ExerciseWeightSteps = changes.ExerciseWeightSteps is { } chosen ? new Dictionary<Guid, double>(chosen) : ExerciseWeightSteps,
            WeeklyRecapEmail = changes.WeeklyRecapEmail ?? WeeklyRecapEmail,
            MonthlyRecapEmail = changes.MonthlyRecapEmail ?? MonthlyRecapEmail,
            YearInReviewEmail = changes.YearInReviewEmail ?? YearInReviewEmail,
            CheckInEmail = changes.CheckInEmail ?? CheckInEmail,
            GoalReachedNotification = changes.GoalReachedNotification ?? GoalReachedNotification,
            ConnectionProblemNotification = changes.ConnectionProblemNotification ?? ConnectionProblemNotification,
            HideSensitiveNumbers = changes.HideSensitiveNumbers ?? HideSensitiveNumbers,
            HiddenDashboardCards = changes.HiddenDashboardCards is { } hidden ? hidden.ToHashSet() : HiddenDashboardCards,
            PinnedDashboardCards = changes.PinnedDashboardCards is { } pinned ? pinned.Distinct().ToList() : PinnedDashboardCards,
            DashboardCardOrder = changes.DashboardCardOrder is { } order ? order.Distinct().ToList() : DashboardCardOrder,
            DashboardRings = changes.DashboardRings is { } r ? r.ToList() : DashboardRings,
            DashboardTodayStyle = changes.DashboardTodayStyle ?? DashboardTodayStyle,
        };
    }
}

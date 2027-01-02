using Bloom.Application.AccessTokens;
using Bloom.Application.ActivitySources;
using Bloom.Application.Body;
using Bloom.Application.CardioFueling;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Emailing;
using Bloom.Application.Exercises;
using Bloom.Application.Goals;
using Bloom.Application.Health;
using Bloom.Application.HealthSources;
using Bloom.Application.Injuries;
using Bloom.Application.Insights;
using Bloom.Application.Leaderboard;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Nutrition;
using Bloom.Application.Predictions;
using Bloom.Application.Programs;
using Bloom.Application.Reviews;
using Bloom.Application.Routes;
using Bloom.Application.SessionPlans;
using Bloom.Application.SickDays;
using Bloom.Application.TrainingLoad;
using Bloom.Application.Users;
using Bloom.Application.WorkoutTemplates;
using Bloom.Infrastructure.Caching;
using Microsoft.Extensions.Caching.Memory;

namespace Bloom.Main.Modules.Application;

public static class ApplicationModule
{
    public static IServiceCollection AddApplicationModule(
        this IServiceCollection services,
        IConfiguration configuration
    )
    {
        // --------------------------------------------------------------------
        // -------------------- Register command use cases --------------------
        // --------------------------------------------------------------------
        //      USERS
        services.AddScoped<IUseCase<RegisterUserInput, RegisterUserOutput>, RegisterUser>();
        services.AddScoped<IUseCase<LoginUserInput, LoginUserOutput>, LoginUser>();
        services.AddScoped<IUseCase<GetRegistrationOptionsInput, GetRegistrationOptionsOutput>, GetRegistrationOptions>();
        services.AddScoped<IUseCase<GetPasswordResetOptionsInput, GetPasswordResetOptionsOutput>, GetPasswordResetOptions>();
        services.AddScoped<IUseCase<RequestPasswordResetInput, RequestPasswordResetOutput>, RequestPasswordReset>();
        services.AddScoped<IUseCase<CreatePasswordResetInput, CreatePasswordResetOutput>, CreatePasswordReset>();
        services.AddScoped<IUseCase<SendPasswordResetEmailInput, SendPasswordResetEmailOutput>, SendPasswordResetEmail>();
        services.AddScoped<IUseCase<CheckPasswordResetInput, CheckPasswordResetOutput>, CheckPasswordReset>();
        services.AddScoped<IUseCase<ResetPasswordInput, ResetPasswordOutput>, ResetPassword>();
        services.AddRetried<UpdateUserInfoInput, UpdateUserInfoOutput, UpdateUserInfo>();
        services.AddRetried<UpdateTechnicalPointsInput, UpdateTechnicalPointsOutput, UpdateTechnicalPoints>();
        services.AddRetried<UpdateUserGearInput, UpdateUserGearOutput, UpdateUserGear>();
        services.AddRetried<RenameUserGearInput, RenameUserGearOutput, RenameUserGear>();
        services.AddRetried<UpdateGearIconInput, UpdateGearIconOutput, UpdateGearIcon>();
        services.AddRetried<UpdateGearLimitInput, UpdateGearLimitOutput, UpdateGearLimit>();
        services.AddRetried<UpdateLeaderboardVisibilityInput, UpdateLeaderboardVisibilityOutput, UpdateLeaderboardVisibility>();
        services.AddRetried<UpdateUserSexInput, UpdateUserSexOutput, UpdateUserSex>();
        services.AddScoped<IUseCase<GetHeartRateZonesInput, GetHeartRateZonesOutput>, GetHeartRateZones>();
        services.AddRetried<UpdateHeartRateZonesInput, UpdateHeartRateZonesOutput, UpdateHeartRateZones>();
        services.AddRetried<ClearHeartRateZonesInput, ClearHeartRateZonesOutput, ClearHeartRateZones>();
        services.AddScoped<IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput>, GetUserPreferences>();
        services.AddRetried<UpdateUserPreferencesInput, UpdateUserPreferencesOutput, UpdateUserPreferences>();
        services.AddScoped<IUseCase<DeleteUserInput>, DeleteUser>();
        services.AddRetried<ChangeUserPasswordInput, ChangeUserPasswordOutput, ChangeUserPassword>();
        services.AddScoped<IUseCase<RenewSessionInput, RenewSessionOutput>, RenewSession>();
        //      ACCESS TOKENS
        services.AddScoped<IUseCase<CreateAccessTokenInput, CreateAccessTokenOutput>, CreateAccessToken>();
        services.AddScoped<IUseCase<ListAccessTokensInput, ListAccessTokensOutput>, ListAccessTokens>();
        services.AddScoped<IUseCase<RevokeAccessTokenInput>, RevokeAccessToken>();
        services.AddScoped<IUseCase<AuthenticateAccessTokenInput, AuthenticateAccessTokenOutput>, AuthenticateAccessToken>();
        //      EMAIL
        services.AddScoped<IUseCase<SendTestEmailInput, SendTestEmailOutput>, SendTestEmail>();
        //      HEALTH DATA
        services.AddScoped<IUseCase<GetCardioFuelInput, GetCardioFuelOutput>, GetCardioFuel>();
        services.AddScoped<IUseCase<SaveRaceInput, SaveRaceOutput>, SaveRace>();
        services.AddScoped<IUseCase<DeleteRaceInput, DeleteRaceOutput>, DeleteRace>();
        services.AddScoped<IUseCase<SetGutLimitInput, SetGutLimitOutput>, SetGutLimit>();
        services.AddScoped<IUseCase<LogFuelIntakeInput, LogFuelIntakeOutput>, LogFuelIntake>();

        services.AddScoped<IUseCase<GetHealthDataInput, GetHealthDataOutput>, GetHealthData>();
        services.AddScoped<IUseCase<GetActiveMinutesInput, GetActiveMinutesOutput>, GetActiveMinutes>();
        services.AddScoped<IUseCase<GetHeartRateDayInput, GetHeartRateDayOutput>, GetHeartRateDay>();
        services.AddScoped<IUseCase<GetSleepNightInput, GetSleepNightOutput>, GetSleepNight>();
        services.AddScoped<IUseCase<GetSleepTimingInput, GetSleepTimingOutput>, GetSleepTiming>();
        services.AddScoped<IUseCase<GetLastingChangeInput, GetLastingChangeOutput>, GetLastingChange>();
        services.AddSingleton(new ReadinessOptions(configuration.GetValue("Readiness:SwcFactor", 1.0)));
        services.AddScoped<IUseCase<GetReadinessInput, GetReadinessOutput>, GetReadiness>();
        services.AddScoped<IUseCase<GetSessionReadinessInput, GetSessionReadinessOutput>, GetSessionReadiness>();
        services.AddScoped<IUseCase<GetSessionPlanInput, GetSessionPlanOutput>, GetSessionPlan>();
        services.AddScoped<IUseCase<GetExercisePlanInput, GetExercisePlanOutput>, GetExercisePlan>();
        services.AddRetried<SetExerciseWeightStepInput, SetExerciseWeightStepOutput, SetExerciseWeightStep>();
        services.AddScoped<IUseCase<SaveWellnessCheckInInput, SaveWellnessCheckInOutput>, SaveWellnessCheckIn>();
        services.AddScoped<IUseCase<IngestDailyActivityInput, IngestDailyActivityOutput>, IngestDailyActivity>();
        services.AddScoped<IUseCase<IngestSleepSessionsInput, IngestSleepSessionsOutput>, IngestSleepSessions>();
        services.AddScoped<IUseCase<IngestHeartMetricsInput, IngestHeartMetricsOutput>, IngestHeartMetrics>();
        services.AddScoped<IUseCase<IngestBodyMeasurementsInput, IngestBodyMeasurementsOutput>, IngestBodyMeasurements>();
        //      INSIGHTS
        services.AddScoped<IUseCase<GetInsightsOverviewInput, GetInsightsOverviewOutput>, GetInsightsOverview>();
        services.AddScoped<IUseCase<GetVo2MaxEstimateInput, GetVo2MaxEstimateOutput>, GetVo2MaxEstimate>();
        services.AddScoped<IUseCase<GetTrainingSeriesInput, GetTrainingSeriesOutput>, GetTrainingSeries>();
        services.AddScoped<IUseCase<GetLiftSeriesInput, GetLiftSeriesOutput>, GetLiftSeries>();
        services.AddScoped<IUseCase<GetExerciseSeriesInput, GetExerciseSeriesOutput>, GetExerciseSeries>();
        services.AddScoped<IUseCase<ListWorkoutSummariesInput, ListWorkoutSummariesOutput>, ListWorkoutSummaries>();
        services.AddScoped<IUseCase<GetExerciseHistoryInput, GetExerciseHistoryOutput>, GetExerciseHistory>();
        services.AddScoped<IUseCase<FindWorkoutByDescriptionInput, FindWorkoutByDescriptionOutput>, FindWorkoutByDescription>();
        services.AddScoped<IUseCase<CompareWorkoutsInput, CompareWorkoutsOutput>, CompareWorkouts>();
        services.AddScoped<IUseCase<ComparePeriodsInput, ComparePeriodsOutput>, ComparePeriods>();
        services.AddScoped<IUseCase<LogWorkoutByNameInput, LogWorkoutByNameOutput>, LogWorkoutByName>();
        services.AddRetried<AddSetsToWorkoutInput, AddSetsToWorkoutOutput, AddSetsToWorkout>();
        services.AddRetried<UndoLastSetInput, UndoLastSetOutput, UndoLastSet>();
        services.AddRetried<EditLoggedWorkoutInput, EditLoggedWorkoutOutput, EditLoggedWorkout>();
        services.AddScoped<IUseCase<SaveTemplateByNameInput, SaveTemplateByNameOutput>, SaveTemplateByName>();
        services.AddRetried<AddWorkoutNoteInput, AddWorkoutNoteOutput, AddWorkoutNote>();
        services.AddScoped<IUseCase<GetMuscleSeriesInput, GetMuscleSeriesOutput>, GetMuscleSeries>();
        services.AddScoped<IUseCase<GetCardioSeriesInput, GetCardioSeriesOutput>, GetCardioSeries>();
        services.AddScoped<IUseCase<GetAssociationsInput, GetAssociationsOutput>, GetAssociations>();
        services.AddScoped<IUseCase<SaveInsightFeedbackInput, SaveInsightFeedbackOutput>, SaveInsightFeedback>();
        services.AddScoped<IUseCase<GetWorkoutInsightInput, GetWorkoutInsightOutput>, GetWorkoutInsight>();
        //      TRAINING LOAD
        services.AddSingleton(new TrainingLoadOptions(
            Math.Max(1, configuration.GetValue("TrainingLoad:FitnessDays", 42)),
            Math.Max(1, configuration.GetValue("TrainingLoad:FatigueDays", 7)),
            Math.Max(0, configuration.GetValue("TrainingLoad:MinutesPerSet", 3d))));
        services.AddScoped<IUseCase<GetTrainingLoadInput, GetTrainingLoadOutput>, GetTrainingLoad>();
        //      PREDICTIONS
        services.AddScoped<IUseCase<GetRacePredictionsInput, GetRacePredictionsOutput>, GetRacePredictions>();
        services.AddScoped<IUseCase<GetCriticalSpeedInput, GetCriticalSpeedOutput>, GetCriticalSpeed>();
        services.AddScoped<IUseCase<GetLiftPredictionInput, GetLiftPredictionOutput>, GetLiftPrediction>();
        //      GOALS
        services.AddScoped<IUseCase<GetGoalsInput, GetGoalsOutput>, GetGoals>();
        services.AddScoped<IUseCase<CreateGoalInput, CreateGoalOutput>, CreateGoal>();
        services.AddScoped<IUseCase<ExtendGoalInput>, ExtendGoal>();
        services.AddScoped<IUseCase<ArchiveGoalInput>, ArchiveGoal>();
        services.AddScoped<IUseCase<MarkGoalSeenInput>, MarkGoalSeen>();
        services.AddScoped<IUseCase<DeleteGoalInput>, DeleteGoal>();
        //      REVIEWS
        services.AddScoped<IUseCase<GetPeriodSummaryInput, GetPeriodSummaryOutput>, GetPeriodSummary>();
        services.AddScoped<IUseCase<GetYearInReviewInput, GetYearInReviewOutput>, GetYearInReview>();
        services.AddScoped<IScheduledJob, SendYearInReviewEmails>();
        services.AddScoped<IScheduledJob, SendRecapEmails>();
        services.AddScoped<IUseCase<UnsubscribeFromRecapEmailsInput, UnsubscribeFromRecapEmailsOutput>, UnsubscribeFromRecapEmails>();
        //      ROUTES
        services.AddScoped<WorkoutRouteSync>();
        services.AddScoped<IScheduledJob, BackfillRoutes>();
        services.AddScoped<IScheduledJob, RecalculateZoneTimes>();
        services.AddScoped<IScheduledJob, FetchRouteWeather>();
        services.AddScoped<IScheduledJob, RefreshAutomaticZones>();
        services.AddScoped<IScheduledJob, RecalculateBestEfforts>();
        services.AddScoped<IScheduledJob, RecalculateExpenditure>();
        services.AddScoped<IScheduledJob, RunWeeklyCheckIns>();
        services.AddScoped<ReconnectEmails>();
        services.AddScoped<IScheduledJob, AutoSyncActivities>();
        services.AddScoped<IScheduledJob, AttachInboxTracks>();
        services.AddScoped<IScheduledJob, AutoPublishPlannedWorkouts>();
        services.AddScoped<IScheduledJob, AutoSyncHealthSources>();
        services.AddScoped<IUseCase<SyncConnectedSourcesInput, SyncConnectedSourcesOutput>, SyncConnectedSources>();
        services.AddScoped<IScheduledJob, BackfillActivityTracks>();
        services.AddScoped<IUseCase<GetRouteBestEffortsInput, GetRouteBestEffortsOutput>, GetRouteBestEfforts>();
        services.AddScoped<IUseCase<GetBestEffortsInput, GetBestEffortsOutput>, GetBestEfforts>();
        services.AddScoped<IUseCase<GetRouteStreamsInput, GetRouteStreamsOutput>, GetRouteStreams>();
        services.AddScoped<IUseCase<GetRouteSplitsInput, GetRouteSplitsOutput>, GetRouteSplits>();
        services.AddScoped<IUseCase<ReadTrackFileInput, ReadTrackFileOutput>, ReadTrackFile>();
        services.AddScoped<IUseCase<AddTrackFileInput, AddTrackFileOutput>, AddTrackFile>();
        services.AddScoped<IUseCase<SetRouteHeartRateGapFillInput, SetRouteHeartRateGapFillOutput>, SetRouteHeartRateGapFill>();
        services.AddScoped<IUseCase<GetRoutePolylinesInput, GetRoutePolylinesOutput>, GetRoutePolylines>();
        //      EXERCISES
        services.AddSingleton<ExerciseCatalogCacheVersion>();
        services.AddScoped<CreateCustomExercise>();
        services.AddScoped<IUseCase<CreateCustomExerciseInput, CreateCustomExerciseOutput>>(sp =>
            new CacheInvalidatingCreateCustomExerciseUseCase(
                sp.GetRequiredService<CreateCustomExercise>(),
                sp.GetRequiredService<ExerciseCatalogCacheVersion>(),
                sp.GetRequiredService<ICurrentUser>()
            ));
        services.AddScoped<UpdateCustomExercise>();
        services.AddScoped<IUseCase<UpdateCustomExerciseInput, UpdateCustomExerciseOutput>>(sp =>
            new CacheInvalidatingUpdateCustomExerciseUseCase(
                sp.GetRequiredService<UpdateCustomExercise>(),
                sp.GetRequiredService<ExerciseCatalogCacheVersion>(),
                sp.GetRequiredService<ICurrentUser>()
            ));
        services.AddScoped<DeleteCustomExercise>();
        services.AddScoped<IUseCase<DeleteCustomExerciseInput>>(sp =>
            new CacheInvalidatingDeleteCustomExerciseUseCase(
                sp.GetRequiredService<DeleteCustomExercise>(),
                sp.GetRequiredService<ExerciseCatalogCacheVersion>(),
                sp.GetRequiredService<ICurrentUser>()
            ));
        //      TEMPLATES
        services.AddScoped<ImportSharedTemplate>();
        services.AddScoped<IUseCase<ImportSharedTemplateInput, ImportSharedTemplateOutput>>(sp =>
            new CacheInvalidatingImportSharedTemplateUseCase(
                sp.GetRequiredService<ImportSharedTemplate>(),
                sp.GetRequiredService<ExerciseCatalogCacheVersion>(),
                sp.GetRequiredService<ICurrentUser>()));
        services.AddScoped<IUseCase<CreateWorkoutTemplateInput, CreateWorkoutTemplateOutput>, CreateWorkoutTemplate>();
        services.AddScoped<IUseCase<UpdateWorkoutTemplateInput, UpdateWorkoutTemplateOutput>, UpdateWorkoutTemplate>();
        services.AddScoped<IUseCase<DeleteWorkoutTemplateInput>, DeleteWorkoutTemplate>();
        //      LOGS
        services.AddRetried<CreateLoggedWorkoutInput, CreateLoggedWorkoutOutput, CreateLoggedWorkout>();
        services.AddScoped<IUseCase<ImportLoggedWorkoutsInput, ImportLoggedWorkoutsOutput>, ImportLoggedWorkouts>();
        services.AddScoped<IUseCase<ListImportBatchesInput, ListImportBatchesOutput>, ListImportBatches>();
        services.AddScoped<IUseCase<UndoImportBatchInput, UndoImportBatchOutput>, UndoImportBatch>();
        services.AddScoped<IUseCase<UpdateLoggedWorkoutInput, UpdateLoggedWorkoutOutput>, UpdateLoggedWorkout>();
        services.AddRetried<SetWorkoutKindInput, SetWorkoutKind>();
        services.AddRetried<RateLoggedWorkoutSessionInput, RateLoggedWorkoutSession>();
        services.AddRetried<DeleteLoggedWorkoutInput, DeleteLoggedWorkout>();
        services.AddRetried<DeleteLoggedWorkoutsInput, DeleteLoggedWorkoutsOutput, DeleteLoggedWorkouts>();
        services.AddScoped<IUseCase<GetWorkoutHeartRateInput, GetWorkoutHeartRateOutput>, GetWorkoutHeartRate>();
        services.AddRetried<ConfirmSetHeartRatePeaksInput, ConfirmSetHeartRatePeaks>();
        services.AddScoped<IUseCase<GetWorkoutSetHeartRateInput, GetWorkoutSetHeartRateOutput>, GetWorkoutSetHeartRate>();
        //      BODY LOG
        services.AddScoped<IUseCase<LogBodyMeasurementInput, LogBodyMeasurementOutput>, LogBodyMeasurement>();
        services.AddScoped<IUseCase<DeleteBodyMeasurementInput>, DeleteBodyMeasurement>();



        // ------------------------------------------------------------------
        // -------------------- Register query use cases --------------------
        // ------------------------------------------------------------------
        //      USERS
        services.AddScoped<IUseCase<GetCurrentUserInput, GetCurrentUserOutput>, GetCurrentUser>();
        //      EXERCISES
        services.AddScoped<IUseCase<FindExerciseByIdInput, FindExerciseByIdOutput>, FindExerciseById>();
        services.AddScoped<SearchExerciseCatalog>();
        services.AddScoped<IUseCase<SearchExerciseCatalogInput, SearchExerciseCatalogOutput>>(sp =>
            new CachedSearchExerciseCatalogUseCase(
                sp.GetRequiredService<SearchExerciseCatalog>(),
                sp.GetRequiredService<IMemoryCache>(),
                sp.GetRequiredService<ICurrentUser>(),
                sp.GetRequiredService<ExerciseCatalogCacheVersion>()
            ));
        //      TEMPLATES
        services.AddScoped<IUseCase<FindUserWorkoutTemplatesInput, FindUserWorkoutTemplatesOutput>, FindUserWorkoutTemplates>();
        services.AddScoped<IUseCase<FindWorkoutTemplateByIdInput, FindWorkoutTemplateByIdOutput>, FindWorkoutTemplateById>();
        services.AddScoped<IUseCase<GetUpNextInput, GetUpNextOutput>, GetUpNext>();
        services.AddScoped<IUseCase<PlanWeekInput, PlanWeekOutput>, PlanWeek>();
        //      LOGS
        services.AddScoped<IUseCase<FindUserLoggedWorkoutsInput, FindUserLoggedWorkoutsOutput>, FindUserLoggedWorkouts>();
        services.AddScoped<IUseCase<FindLoggedWorkoutByIdInput, FindLoggedWorkoutByIdOutput>, FindLoggedWorkoutById>();
        services.AddScoped<IUseCase<GetLoggedExercisePrsInput, GetLoggedExercisePrsOutput>, GetLoggedExercisePrs>();
        services.AddScoped<IUseCase<GetLoggedExerciseVolumeInput, GetLoggedExerciseVolumeOutput>, GetLoggedExerciseVolume>();
        //      BODY LOG
        services.AddScoped<IUseCase<ListBodyMeasurementsInput, ListBodyMeasurementsOutput>, ListBodyMeasurements>();
        services.AddScoped<IUseCase<GetWeightNoiseInput, GetWeightNoiseOutput>, GetWeightNoise>();
        services.AddScoped<IUseCase<ListFoodsInput, ListFoodsOutput>, ListFoods>();
        services.AddScoped<IUseCase<CreateFoodInput, CreateFoodOutput>, CreateFood>();
        services.AddScoped<IUseCase<UpdateFoodInput, UpdateFoodOutput>, UpdateFood>();
        services.AddScoped<IUseCase<DeleteFoodInput>, DeleteFood>();
        services.AddScoped<IUseCase<GetFoodDayInput, GetFoodDayOutput>, GetFoodDay>();
        services.AddScoped<IUseCase<GetFoodDaysInput, GetFoodDaysOutput>, GetFoodDays>();
        services.AddScoped<IUseCase<ImportHealthArchiveInput, ImportHealthArchiveOutput>, ImportHealthArchive>();
        services.AddScoped<IUseCase<RemoveHealthArchiveDataInput, RemoveHealthArchiveDataOutput>, RemoveHealthArchiveData>();
        services.AddScoped<IUseCase<GetWaterDayInput, GetWaterDayOutput>, GetWaterDay>();
        services.AddRetried<LogWaterInput, LogWaterOutput, LogWater>();
        services.AddScoped<IUseCase<ExportFoodLogInput, ExportFoodLogOutput>, ExportFoodLog>();
        services.AddRetried<IngestFoodEntriesInput, IngestFoodEntriesOutput, IngestFoodEntries>();
        services.AddRetried<LogFoodEntryInput, LogFoodEntryOutput, LogFoodEntry>();
        services.AddRetried<LogFoodEntriesInput, LogFoodEntriesOutput, LogFoodEntries>();
        services.AddRetried<UpdateFoodEntryInput, UpdateFoodEntryOutput, UpdateFoodEntry>();
        services.AddRetried<DeleteFoodEntryInput, DeleteFoodEntryOutput, DeleteFoodEntry>();
        services.AddRetried<SetFoodDayStatusInput, SetFoodDayStatusOutput, SetFoodDayStatus>();
        services.AddScoped<IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput>, GetNutritionTargets>();
        services.AddScoped<IUseCase<GetWeeklyProteinInput, GetWeeklyProteinOutput>, GetWeeklyProtein>();
        services.AddScoped<IUseCase<ParseMealTextInput, ParseMealTextOutput>, ParseMealText>();
        services.AddScoped<IUseCase<GetShoppingListInput, GetShoppingListOutput>, GetShoppingList>();
        services.AddScoped<IUseCase<SearchMyFoodsInput, SearchMyFoodsOutput>, SearchMyFoods>();
        services.AddScoped<IUseCase<ListProgramsInput, ListProgramsOutput>, ListPrograms>();
        services.AddScoped<IUseCase<SaveProgramInput, SaveProgramOutput>, SaveProgram>();
        services.AddScoped<IUseCase<DeleteProgramInput, DeleteProgramOutput>, DeleteProgram>();
        services.AddScoped<IUseCase<SetProgramStartInput, SetProgramStartOutput>, SetProgramStart>();
        services.AddScoped<IUseCase<MoveProgramWorkoutInput, MoveProgramWorkoutOutput>, MoveProgramWorkout>();
        services.AddScoped<IUseCase<LinkProgramWorkoutInput, LinkProgramWorkoutOutput>, LinkProgramWorkout>();
        services.AddScoped<IUseCase<SkipProgramWorkoutsInput, SkipProgramWorkoutsOutput>, SkipProgramWorkouts>();
        services.AddScoped<IUseCase<GetInjuriesInput, GetInjuriesOutput>, GetInjuries>();
        services.AddScoped<IUseCase<SuggestInjuryExercisesInput, SuggestInjuryExercisesOutput>, SuggestInjuryExercises>();
        services.AddScoped<IUseCase<SaveInjuryInput, SaveInjuryOutput>, SaveInjury>();
        services.AddScoped<IUseCase<DeleteInjuryInput>, DeleteInjury>();

        services.AddScoped<IUseCase<GetSickPeriodsInput, GetSickPeriodsOutput>, GetSickPeriods>();
        services.AddScoped<IUseCase<SaveSickPeriodInput, SaveSickPeriodOutput>, SaveSickPeriod>();
        services.AddScoped<IUseCase<DeleteSickPeriodInput>, DeleteSickPeriod>();
        services.AddScoped<IUseCase<GetSickReturnInput, GetSickReturnOutput>, GetSickReturn>();
        services.AddScoped<IUseCase<EndSickPeriodInput, EndSickPeriodOutput>, EndSickPeriod>();
        services.AddRetried<AnswerSickQuestionInput, AnswerSickQuestion>();
        services.AddRetried<LogFoodItemsInput, LogFoodItemsOutput, LogFoodItems>();
        services.AddScoped<IUseCase<SetNutritionTargetsInput, SetNutritionTargetsOutput>, SetNutritionTargets>();
        services.AddScoped<IUseCase<GetWeeklyCheckInInput, GetWeeklyCheckInOutput>, GetWeeklyCheckIn>();
        services.AddScoped<IUseCase<SetNutritionGoalInput, SetNutritionGoalOutput>, SetNutritionGoal>();
        services.AddScoped<IUseCase<RunCheckInInput, RunCheckInOutput>, RunCheckIn>();
        services.AddScoped<IUseCase<AcceptCheckInInput, AcceptCheckInOutput>, AcceptCheckIn>();
        services.AddScoped<IUseCase<SkipCheckInInput, SkipCheckInOutput>, SkipCheckIn>();
        services.AddScoped<IUseCase<ImportMacroFactorInput, ImportMacroFactorOutput>, ImportMacroFactor>();
        services.AddScoped<IUseCase<SearchFoodsInput, SearchFoodsOutput>, SearchFoods>();
        services.AddScoped<IUseCase<SaveDatabaseFoodInput, SaveDatabaseFoodOutput>, SaveDatabaseFood>();
        services.AddScoped<IUseCase<GetRecentFoodsInput, GetRecentFoodsOutput>, GetRecentFoods>();
        services.AddScoped<IUseCase<GetNextMealInput, GetNextMealOutput>, GetNextMeal>();
        services.AddScoped<IUseCase<GetUsualMealsInput, GetUsualMealsOutput>, GetUsualMeals>();
        services.AddScoped<IUseCase<SuggestNextMealInput, SuggestNextMealOutput>, SuggestNextMeal>();
        services.AddScoped<IUseCase<CompletePlateInput, CompletePlateOutput>, CompletePlate>();
        services.AddScoped<IUseCase<GetFoodsGoingWithInput, GetFoodsGoingWithOutput>, GetFoodsGoingWith>();
        services.AddScoped<IUseCase<GetExpenditureInput, GetExpenditureOutput>, GetExpenditure>();
        services.AddScoped<IUseCase<ProjectWeightInput, ProjectWeightOutput>, ProjectWeight>();
        services.AddScoped<IUseCase<GetEnergyBalanceInput, GetEnergyBalanceOutput>, GetEnergyBalance>();
        services.AddRetried<CopyFoodEntriesInput, CopyFoodEntriesOutput, CopyFoodEntries>();
        services.AddScoped<IUseCase<CreateSavedMealInput, CreateSavedMealOutput>, CreateSavedMeal>();
        services.AddScoped<IUseCase<ListSavedMealsInput, ListSavedMealsOutput>, ListSavedMeals>();
        services.AddScoped<IUseCase<ListNutrientsInput, ListNutrientsOutput>, ListNutrients>();
        services.AddScoped<IUseCase<GetNutrientSummaryInput, NutrientSummaryData>, GetNutrientSummary>();
        services.AddScoped<IUseCase<GetNutrientTargetsInput, GetNutrientTargetsOutput>, GetNutrientTargets>();
        services.AddScoped<IUseCase<SetNutrientTargetsInput, SetNutrientTargetsOutput>, SetNutrientTargets>();
        services.AddScoped<IUseCase<UpdateSavedMealInput, UpdateSavedMealOutput>, UpdateSavedMeal>();
        services.AddScoped<IUseCase<DeleteSavedMealInput>, DeleteSavedMeal>();
        services.AddRetried<LogSavedMealInput, LogSavedMealOutput, LogSavedMeal>();
        services.AddScoped<IUseCase<CreateRecipeInput, CreateRecipeOutput>, CreateRecipe>();
        services.AddScoped<IUseCase<UpdateRecipeInput, UpdateRecipeOutput>, UpdateRecipe>();
        services.AddScoped<IUseCase<SaveRecipeInput, SaveRecipeOutput>, SaveRecipe>();
        services.AddScoped<IUseCase<SaveMealInput, SaveMealOutput>, SaveMeal>();
        services.AddScoped<IUseCase<ScaleMealInput, ScaleMealOutput>, ScaleMeal>();
        services.AddScoped<IUseCase<SwapIngredientInput, SwapIngredientOutput>, SwapIngredient>();
        services.AddScoped<IUseCase<FitMealInput, FitMealOutput>, FitMeal>();
        services.AddScoped<IUseCase<LogMealOnDaysInput, LogMealOnDaysOutput>, LogMealOnDays>();
        //      LEADERBOARD
        services.AddScoped<IUseCase<GetMonthlyLeaderboardInput, GetMonthlyLeaderboardOutput>, GetMonthlyLeaderboard>();
        //      STRAVA
        // Activity sources (Strava, ...): one set of use cases for every connector behind IActivitySource.
        services.AddScoped<ActivityWorkoutMapper>();
        services.AddScoped<ActivityImporter>();
        services.AddScoped<InboxTracks>();
        services.AddScoped<PlannedWorkoutPublishing>();
        services.AddScoped<IUseCase<PublishPlannedWorkoutsInput, PublishPlannedWorkoutsOutput>, PublishPlannedWorkouts>();
        services.AddScoped<ActivityInbox>();
        services.AddScoped<IUseCase<GetActivityInboxInput, GetActivityInboxOutput>, GetActivityInbox>();
        services.AddScoped<IUseCase<AcceptInboxActivityInput, AcceptInboxActivityOutput>, AcceptInboxActivity>();
        services.AddScoped<IUseCase<MergeInboxActivityInput, MergeInboxActivityOutput>, MergeInboxActivity>();
        services.AddScoped<IUseCase<DismissInboxActivityInput, DismissInboxActivityOutput>, DismissInboxActivity>();
        services.AddScoped<IUseCase<ReopenInboxActivityInput, ReopenInboxActivityOutput>, ReopenInboxActivity>();
        services.AddScoped<IUseCase<GetEverydaySuggestionInput, GetEverydaySuggestionOutput>, GetEverydaySuggestion>();
        services.AddScoped<IUseCase<AnswerEverydaySuggestionInput>, AnswerEverydaySuggestion>();
        services.AddScoped<IUseCase<SetSourceInboxRulesInput, SetSourceInboxRulesOutput>, SetSourceInboxRules>();
        services.AddScoped<IUseCase<GetActivitySourceStatusInput, GetActivitySourceStatusOutput>, GetActivitySourceStatus>();
        services.AddScoped<IUseCase<ConnectActivitySourceInput, ConnectActivitySourceOutput>, ConnectActivitySource>();
        services.AddScoped<IUseCase<ConnectActivitySourceWithKeyInput, ConnectActivitySourceWithKeyOutput>, ConnectActivitySourceWithKey>();
        services.AddScoped<IUseCase<DisconnectActivitySourceInput>, DisconnectActivitySource>();
        services.AddScoped<IUseCase<ImportActivityHistoryInput, ImportActivityHistoryOutput>, ImportActivityHistory>();
        services.AddScoped<IUseCase<SyncActivitiesInput, SyncActivitiesOutput>, SyncActivities>();
        services.AddScoped<IUseCase<HandleActivityEventInput, HandleActivityEventOutput>, HandleActivityEvent>();
        services.AddScoped<IUseCase<HandleActivitySourceDeauthorizationInput, HandleActivitySourceDeauthorizationOutput>, HandleActivitySourceDeauthorization>();
        //      GOOGLE HEALTH
        services.AddScoped<IUseCase<GetHealthSourceStatusInput, GetHealthSourceStatusOutput>, GetHealthSourceStatus>();
        services.AddScoped<IUseCase<ConnectHealthSourceInput, ConnectHealthSourceOutput>, ConnectHealthSource>();
        services.AddScoped<IUseCase<SyncHealthSourceInput, SyncHealthSourceOutput>, SyncHealthSource>();
        services.AddScoped<IUseCase<HandleHealthChangeInput, HandleHealthChangeOutput>, HandleHealthChange>();
        services.AddScoped<IUseCase<DisconnectHealthSourceInput, DisconnectHealthSourceOutput>, DisconnectHealthSource>();

        return services;
    }
}

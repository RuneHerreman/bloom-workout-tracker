using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Application.Routes;
using Bloom.Domain.AccessTokens;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Body;
using Bloom.Domain.CardioFueling;
using Bloom.Domain.Exercises;
using Bloom.Domain.Goals;
using Bloom.Domain.Health;
using Bloom.Domain.Imports;
using Bloom.Domain.Injuries;
using Bloom.Domain.Insights;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Nutrition;
using Bloom.Domain.PasswordResets;
using Bloom.Domain.Reviews;
using Bloom.Domain.Routes;
using Bloom.Domain.SickDays;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.Users;
using Bloom.Domain.WorkoutTemplates;
using UnitTests.Application.Mocks;

namespace UnitTests.Application.Shared;

public abstract class ApplicationTestBase
{
    protected readonly TestDomainEventPublisher DomainEventPublisher;
    protected readonly InMemoryUserRepository UserRepository;
    protected readonly InMemoryExerciseRepository ExerciseRepository;
    protected readonly InMemoryLoggedWorkoutRepository LoggedWorkoutRepository;
    protected readonly InMemoryWorkoutTemplateRepository WorkoutTemplateRepository;
    protected readonly InMemoryImportBatchRepository ImportBatchRepository;
    protected readonly InMemoryBodyMeasurementRepository BodyMeasurementRepository;
    protected readonly InMemoryDailyActivityRepository DailyActivityRepository;
    protected readonly InMemorySleepSessionRepository SleepSessionRepository;
    protected readonly InMemoryHeartMetricsRepository HeartMetricsRepository;
    protected readonly InMemoryHeartRateDayRepository HeartRateDayRepository;
    protected readonly InMemoryInboxActivityRepository InboxActivityRepository;
    protected readonly InMemoryPublishedWorkoutRepository PublishedWorkoutRepository = new();
    protected readonly InMemoryWellnessCheckInRepository WellnessCheckInRepository = new();
    protected readonly InMemorySickPeriodRepository SickPeriodRepository = new();
    protected readonly InMemoryInjuryRepository InjuryRepository = new();
    protected readonly InMemoryActivitySourceConnectionRepository ActivitySourceConnectionRepository;
    protected readonly InMemoryAccessTokenRepository AccessTokenRepository;
    protected readonly InMemoryYearInReviewDeliveryRepository YearInReviewDeliveryRepository;
    protected readonly InMemoryActivityRouteRepository ActivityRouteRepository;
    protected readonly WorkoutRouteSync Routes;
    protected readonly InMemoryFoodRepository FoodRepository;
    protected readonly InMemoryFoodDayRepository FoodDayRepository;
    protected readonly InMemorySavedMealRepository SavedMealRepository;
    protected readonly InMemoryNutritionTargetsRepository NutritionTargetsRepository;
    protected readonly InMemoryExpenditureHistoryRepository ExpenditureHistoryRepository;
    protected readonly InMemoryNutritionGoalRepository NutritionGoalRepository;
    protected readonly InMemoryWaterDayRepository WaterDayRepository = new();
    protected readonly InMemoryCheckInRepository CheckInRepository;
    protected readonly InMemoryGoalRepository GoalRepository = new();
    protected readonly InMemoryCardioFuelRepository CardioFuelRepository = new();
    protected readonly InMemoryTrainingProgramRepository ProgramRepository = new();
    protected readonly InMemoryInsightFeedbackRepository InsightFeedbackRepository = new();
    protected readonly InMemoryPasswordResetRepository PasswordResetRepository = new();
    protected readonly InMemoryUnitOfWork UnitOfWork;

    protected ApplicationTestBase()
    {
        ActivitySourceConnectionRepository = new InMemoryActivitySourceConnectionRepository();
        DomainEventPublisher = new TestDomainEventPublisher();
        UserRepository = new InMemoryUserRepository();
        ExerciseRepository = new InMemoryExerciseRepository();
        LoggedWorkoutRepository = new InMemoryLoggedWorkoutRepository();
        WorkoutTemplateRepository = new InMemoryWorkoutTemplateRepository();
        ImportBatchRepository = new InMemoryImportBatchRepository();
        BodyMeasurementRepository = new InMemoryBodyMeasurementRepository();
        DailyActivityRepository = new InMemoryDailyActivityRepository();
        SleepSessionRepository = new InMemorySleepSessionRepository();
        HeartMetricsRepository = new InMemoryHeartMetricsRepository();
        HeartRateDayRepository = new InMemoryHeartRateDayRepository();
        InboxActivityRepository = new InMemoryInboxActivityRepository();
        AccessTokenRepository = new InMemoryAccessTokenRepository();
        YearInReviewDeliveryRepository = new InMemoryYearInReviewDeliveryRepository();
        ActivityRouteRepository = new InMemoryActivityRouteRepository(LoggedWorkoutRepository);
        Routes = new WorkoutRouteSync(TimeProvider.System, CreateLogger<WorkoutRouteSync>());

        FoodRepository = new InMemoryFoodRepository();
        FoodDayRepository = new InMemoryFoodDayRepository();
        SavedMealRepository = new InMemorySavedMealRepository();
        NutritionTargetsRepository = new InMemoryNutritionTargetsRepository();
        ExpenditureHistoryRepository = new InMemoryExpenditureHistoryRepository(FoodDayRepository);
        NutritionGoalRepository = new InMemoryNutritionGoalRepository();
        CheckInRepository = new InMemoryCheckInRepository();

        UnitOfWork = new InMemoryUnitOfWork(DomainEventPublisher);
        UnitOfWork.RegisterRepository<IFoodRepository>(FoodRepository);
        UnitOfWork.RegisterRepository<IFoodDayRepository>(FoodDayRepository);
        UnitOfWork.RegisterRepository<ISavedMealRepository>(SavedMealRepository);
        UnitOfWork.RegisterRepository<INutritionTargetsRepository>(NutritionTargetsRepository);
        UnitOfWork.RegisterRepository<IExpenditureHistoryRepository>(ExpenditureHistoryRepository);
        UnitOfWork.RegisterRepository<INutritionGoalRepository>(NutritionGoalRepository);
        UnitOfWork.RegisterRepository<IWaterDayRepository>(WaterDayRepository);
        UnitOfWork.RegisterRepository<ICheckInRepository>(CheckInRepository);
        UnitOfWork.RegisterRepository<IGoalRepository>(GoalRepository);
        UnitOfWork.RegisterRepository<ICardioFuelRepository>(CardioFuelRepository);
        UnitOfWork.RegisterRepository<ITrainingProgramRepository>(ProgramRepository);
        UnitOfWork.RegisterRepository<IInsightFeedbackRepository>(InsightFeedbackRepository);
        UnitOfWork.RegisterRepository<IPasswordResetRepository>(PasswordResetRepository);
        UnitOfWork.RegisterRepository<IActivitySourceConnectionRepository>(ActivitySourceConnectionRepository);
        UnitOfWork.RegisterRepository<IUserRepository>(UserRepository);
        UnitOfWork.RegisterRepository<IExerciseRepository>(ExerciseRepository);
        UnitOfWork.RegisterRepository<ILoggedWorkoutRepository>(LoggedWorkoutRepository);
        UnitOfWork.RegisterRepository<IWorkoutTemplateRepository>(WorkoutTemplateRepository);
        UnitOfWork.RegisterRepository<IImportBatchRepository>(ImportBatchRepository);
        UnitOfWork.RegisterRepository<IBodyMeasurementRepository>(BodyMeasurementRepository);
        UnitOfWork.RegisterRepository<IDailyActivityRepository>(DailyActivityRepository);
        UnitOfWork.RegisterRepository<ISleepSessionRepository>(SleepSessionRepository);
        UnitOfWork.RegisterRepository<IHeartMetricsRepository>(HeartMetricsRepository);
        UnitOfWork.RegisterRepository<IHeartRateDayRepository>(HeartRateDayRepository);
        UnitOfWork.RegisterRepository<IInboxActivityRepository>(InboxActivityRepository);
        UnitOfWork.RegisterRepository<IPublishedWorkoutRepository>(PublishedWorkoutRepository);
        UnitOfWork.RegisterRepository<IWellnessCheckInRepository>(WellnessCheckInRepository);
        UnitOfWork.RegisterRepository<ISickPeriodRepository>(SickPeriodRepository);
        UnitOfWork.RegisterRepository<IInjuryRepository>(InjuryRepository);
        UnitOfWork.RegisterRepository<IAccessTokenRepository>(AccessTokenRepository);
        UnitOfWork.RegisterRepository<IYearInReviewDeliveryRepository>(YearInReviewDeliveryRepository);
        UnitOfWork.RegisterRepository<IActivityRouteRepository>(ActivityRouteRepository);
        UnitOfWork.RegisterRepository<IRecapDeliveryRepository>(new InMemoryRecapDeliveryRepository());
    }

    protected static TestLogger<T> CreateLogger<T>() => new();

    /// <summary>A person's Google Health connection: one more activity-source connection.</summary>
    protected static ActivitySourceConnection GoogleConnection(UserId userId, string healthUserId, string accessToken, string refreshToken, DateTime expiresAt) =>
        NewGoogleConnection(userId, healthUserId, accessToken, refreshToken, expiresAt);

    private static ActivitySourceConnection NewGoogleConnection(UserId userId, string healthUserId, string accessToken, string refreshToken, DateTime expiresAt)
    {
        var conn = ActivitySourceConnection.Create(userId, Bloom.Infrastructure.GoogleHealth.GoogleHealthApiClient.SourceName, healthUserId, accessToken, refreshToken, expiresAt, "Google Health");
        conn.ReviewOverlaps(true);
        return conn;
    }

    protected ActivityInbox CreateActivityInbox(params IActivitySource[] sources) =>
        new(new ActivityWorkoutMapper(ExerciseRepository, CreateLogger<ActivityWorkoutMapper>()), Routes, CreateInboxTracks(sources));

    protected InboxTracks CreateInboxTracks(params IActivitySource[] sources) =>
        new(sources, CreateActivityImporter(), Routes, CreateLogger<InboxTracks>());

    protected ActivityImporter CreateActivityImporter() =>
        new(new ActivityWorkoutMapper(ExerciseRepository, CreateLogger<ActivityWorkoutMapper>()), Routes, CreateLogger<ActivityImporter>());

    /// <summary>The import of Google Health data, with workouts going through the same activity importer as every other source.</summary>
    protected HealthDataImporter CreateGoogleHealthImportService(UnitTests.Application.Mocks.FakeGoogleHealth google) =>
        new([google], new SubstituteHeartRate(TimeProvider.System, CreateLogger<SubstituteHeartRate>()), CreateActivityImporter(),
            [new Bloom.Infrastructure.GoogleHealth.GoogleHealthActivitySource(google, google)], CreateLogger<HealthDataImporter>());
}

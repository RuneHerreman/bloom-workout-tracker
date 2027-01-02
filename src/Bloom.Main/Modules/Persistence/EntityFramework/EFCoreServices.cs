using Bloom.Application.Contracts.Ports;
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
using Bloom.Domain.Shared.DomainEvents;
using Bloom.Domain.SickDays;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.Users;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Infrastructure.Persistence;
using Bloom.Infrastructure.Persistence.EntityFramework;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Vendors;
using Bloom.Infrastructure.Persistence.EntityFramework.Interceptors;
using Bloom.Infrastructure.Persistence.EntityFramework.Queries;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Bloom.Infrastructure.Persistence.EntityFramework.Seeders;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Main.Modules.Persistence.EntityFramework;

public static class EFCoreServices
{
    public static IServiceCollection AddEFCoreServices(this IServiceCollection services, IConfiguration configuration)
    {
        return services
            .AddInterceptors()
            .AddSeeders()
            .AddDbContext(configuration)
            .AddRepositories()
            .AddQueries()
            .AddUnitOfWork();
    }

    public static IServiceCollection AddUnitOfWork(this IServiceCollection services)
    {
        return services
            .AddScoped<IUnitOfWork, EfCoreUnitOfWork>(sp =>
            {
                ILogger<EfCoreUnitOfWork> logger =
                    sp.GetRequiredService<ILogger<EfCoreUnitOfWork>>();

                DomainDbContext context = sp.GetRequiredService<DomainDbContext>();

                IUserRepository userRepository = sp.GetRequiredService<IUserRepository>();
                IWorkoutTemplateRepository workoutTemplateRepository = sp.GetRequiredService<IWorkoutTemplateRepository>();
                IExerciseRepository exerciseRepository = sp.GetRequiredService<IExerciseRepository>();
                ILoggedWorkoutRepository loggedWorkoutRepository = sp.GetRequiredService<ILoggedWorkoutRepository>();

                IActivitySourceConnectionRepository activitySourceConnectionRepository = sp.GetRequiredService<IActivitySourceConnectionRepository>();
                IImportBatchRepository importBatchRepository = sp.GetRequiredService<IImportBatchRepository>();
                IBodyMeasurementRepository bodyMeasurementRepository = sp.GetRequiredService<IBodyMeasurementRepository>();
                IDailyActivityRepository dailyActivityRepository = sp.GetRequiredService<IDailyActivityRepository>();
                ISleepSessionRepository sleepSessionRepository = sp.GetRequiredService<ISleepSessionRepository>();
                IHeartMetricsRepository heartMetricsRepository = sp.GetRequiredService<IHeartMetricsRepository>();
                IHeartRateDayRepository heartRateDayRepository = sp.GetRequiredService<IHeartRateDayRepository>();
                IInboxActivityRepository inboxActivityRepository = sp.GetRequiredService<IInboxActivityRepository>();
                IWellnessCheckInRepository wellnessCheckInRepository = sp.GetRequiredService<IWellnessCheckInRepository>();
                IAccessTokenRepository accessTokenRepository = sp.GetRequiredService<IAccessTokenRepository>();
                IYearInReviewDeliveryRepository yearInReviewDeliveryRepository = sp.GetRequiredService<IYearInReviewDeliveryRepository>();
                IActivityRouteRepository activityRouteRepository = sp.GetRequiredService<IActivityRouteRepository>();
                IFoodRepository foodRepository = sp.GetRequiredService<IFoodRepository>();
                IFoodDayRepository foodDayRepository = sp.GetRequiredService<IFoodDayRepository>();
                INutritionTargetsRepository nutritionTargetsRepository = sp.GetRequiredService<INutritionTargetsRepository>();
                ISavedMealRepository savedMealRepository = sp.GetRequiredService<ISavedMealRepository>();
                ITrainingProgramRepository trainingProgramRepository = sp.GetRequiredService<ITrainingProgramRepository>();
                ICardioFuelRepository cardioFuelRepository = sp.GetRequiredService<ICardioFuelRepository>();
                IExpenditureHistoryRepository expenditureHistoryRepository = sp.GetRequiredService<IExpenditureHistoryRepository>();
                INutritionGoalRepository nutritionGoalRepository = sp.GetRequiredService<INutritionGoalRepository>();
                ICheckInRepository checkInRepository = sp.GetRequiredService<ICheckInRepository>();

                EfCoreUnitOfWork uow = new(context, logger);

                // Register repositories with the unit of work
                uow.RegisterRepository(userRepository);
                uow.RegisterRepository(workoutTemplateRepository);
                uow.RegisterRepository(exerciseRepository);
                uow.RegisterRepository(loggedWorkoutRepository);
                uow.RegisterRepository(activitySourceConnectionRepository);
                uow.RegisterRepository(importBatchRepository);
                uow.RegisterRepository(bodyMeasurementRepository);
                uow.RegisterRepository(dailyActivityRepository);
                uow.RegisterRepository(sleepSessionRepository);
                uow.RegisterRepository(heartMetricsRepository);
                uow.RegisterRepository(heartRateDayRepository);
                uow.RegisterRepository(inboxActivityRepository);
                uow.RegisterRepository(sp.GetRequiredService<IPublishedWorkoutRepository>());
                uow.RegisterRepository(wellnessCheckInRepository);
                uow.RegisterRepository(sp.GetRequiredService<ISickPeriodRepository>());
                uow.RegisterRepository(sp.GetRequiredService<IInjuryRepository>());
                uow.RegisterRepository(accessTokenRepository);
                uow.RegisterRepository(yearInReviewDeliveryRepository);
                uow.RegisterRepository(sp.GetRequiredService<IRecapDeliveryRepository>());
                uow.RegisterRepository(activityRouteRepository);
                uow.RegisterRepository(foodRepository);
                uow.RegisterRepository(foodDayRepository);
                uow.RegisterRepository(sp.GetRequiredService<IWaterDayRepository>());
                uow.RegisterRepository(nutritionTargetsRepository);
                uow.RegisterRepository(savedMealRepository);
                uow.RegisterRepository(trainingProgramRepository);
                uow.RegisterRepository(cardioFuelRepository);
                uow.RegisterRepository(expenditureHistoryRepository);
                uow.RegisterRepository(nutritionGoalRepository);
                uow.RegisterRepository(checkInRepository);
                uow.RegisterRepository(sp.GetRequiredService<IGoalRepository>());
                uow.RegisterRepository(sp.GetRequiredService<IInsightFeedbackRepository>());
                uow.RegisterRepository(sp.GetRequiredService<IPasswordResetRepository>());

                return uow;
            });
    }

    public static IServiceCollection AddRepositories(this IServiceCollection services)
    {
        return services
            .AddScoped<IUserRepository, UserRepository>()
            .AddScoped<IWorkoutTemplateRepository, WorkoutTemplateRepository>()
            .AddScoped<IExerciseRepository, ExerciseRepository>()
            .AddScoped<ILoggedWorkoutRepository, LoggedWorkoutRepository>()
            .AddScoped<IActivitySourceConnectionRepository, ActivitySourceConnectionRepository>()
            .AddScoped<IImportBatchRepository, ImportBatchRepository>()
            .AddScoped<IBodyMeasurementRepository, BodyMeasurementRepository>()
            .AddScoped<IDailyActivityRepository, DailyActivityRepository>()
            .AddScoped<ISleepSessionRepository, SleepSessionRepository>()
            .AddScoped<IHeartMetricsRepository, HeartMetricsRepository>()
            .AddScoped<IHeartRateDayRepository, HeartRateDayRepository>()
            .AddScoped<IInboxActivityRepository, InboxActivityRepository>()
            .AddScoped<IPublishedWorkoutRepository, PublishedWorkoutRepository>()
            .AddScoped<IWellnessCheckInRepository, WellnessCheckInRepository>()
            .AddScoped<ISickPeriodRepository, SickPeriodRepository>()
            .AddScoped<IInjuryRepository, InjuryRepository>()
            .AddScoped<IAccessTokenRepository, AccessTokenRepository>()
            .AddScoped<IYearInReviewDeliveryRepository, YearInReviewDeliveryRepository>()
            .AddScoped<IRecapDeliveryRepository, RecapDeliveryRepository>()
            .AddScoped<IActivityRouteRepository, ActivityRouteRepository>()
            .AddScoped<IFoodRepository, FoodRepository>()
            .AddScoped<IFoodDayRepository, FoodDayRepository>()
            .AddScoped<IWaterDayRepository, WaterDayRepository>()
            .AddScoped<INutritionTargetsRepository, NutritionTargetsRepository>()
            .AddScoped<ISavedMealRepository, SavedMealRepository>()
            .AddScoped<ITrainingProgramRepository, TrainingProgramRepository>()
            .AddScoped<ICardioFuelRepository, CardioFuelRepository>()
            .AddScoped<IExpenditureHistoryRepository, ExpenditureHistoryRepository>()
            .AddScoped<INutritionGoalRepository, NutritionGoalRepository>()
            .AddScoped<ICheckInRepository, CheckInRepository>()
            .AddScoped<IGoalRepository, GoalRepository>()
            .AddScoped<IInsightFeedbackRepository, InsightFeedbackRepository>()
            .AddScoped<IPasswordResetRepository, PasswordResetRepository>();
    }

    public static IServiceCollection AddQueries(this IServiceCollection services)
    {
        return services
            .AddScoped<ISearchExerciseCatalogQuery, SearchExerciseCatalogQuery>()
            .AddScoped<IFindWorkoutTemplatesQuery, FindWorkoutTemplatesQuery>()
            .AddScoped<IFindLoggedWorkoutsQuery, FindLoggedWorkoutsQuery>()
            .AddScoped<IFindUsersQuery, FindUsersQuery>()
            .AddScoped<ITrainingDaysQuery, TrainingDaysQuery>()
            .AddScoped<ITrainingSessionsQuery, TrainingSessionsQuery>()
            .AddScoped<IEnergyWorkoutsQuery, EnergyWorkoutsQuery>()
            .AddScoped<ITrainingSetsQuery, TrainingSetsQuery>()
            .AddScoped<ITrainingHistoryQuery, TrainingHistoryQuery>();
    }

    public static async Task<WebApplication> SeedData(this WebApplication app)
    {
        using var scope = app.Services.CreateScope();
        DomainDbSeeder seeder = scope.ServiceProvider.GetRequiredService<DomainDbSeeder>();

        await seeder.SeedProductionData();

        // Seed:RecentDays=false leaves out the dev user's last three weeks of health and food data (the e2e suite, which
        // logs in as that user, expects its pages as they were).
        if (app.Environment.IsDevelopment())
            await seeder.SeedDevelopmentData(recentDays: app.Configuration.GetValue("Seed:RecentDays", true));

        return app;
    }

    private static IServiceCollection AddSeeders(
        this IServiceCollection services
    )
    {
        return services.AddScoped<DomainDbSeeder>();
    }

    private static IServiceCollection AddInterceptors(
        this IServiceCollection services
    )
    {
        services.AddSingleton<IDomainEventPublisher, NoOpDomainEventPublisher>();
        return services.AddScoped<PublishDomainEventsInterceptor>();
    }

    private sealed class NoOpDomainEventPublisher : IDomainEventPublisher
    {
        public Task Publish(IDomainEvent domainEvent) => Task.CompletedTask;
        public void Register(IDomainEventListener listener) { }
    }

    private static IServiceCollection AddDbContext(
        this IServiceCollection services,
        IConfiguration configuration
    )
    {
        string? databaseProvider = configuration.GetValue<string>("Database:Provider")
                                  ?? configuration.GetValue<string>("DefaultConnection:Provider");

        if (string.IsNullOrWhiteSpace(databaseProvider))
            throw new InvalidOperationException(
                "Missing database provider configuration. Configure either 'Database:Provider' or 'DefaultConnection:Provider'."
            );
        switch (databaseProvider)
        {
            case "PostgreSQL":
                services.AddDbContext<DomainDbContext, PostgresDomainDbContext>();
                services.AddDbContext<QueryDbContext, PostgresQueryDbContext>();
                break;
            default:
                throw new NotSupportedException($"Database provider '{databaseProvider}' is not supported.");
        }

        return services;
    }
}

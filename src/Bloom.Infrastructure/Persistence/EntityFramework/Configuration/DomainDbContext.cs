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
using Bloom.Infrastructure.GenericFoods;
using Bloom.Infrastructure.MealIdeas;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Domain;
using Howestprime.Movies.Infrastructure.Persistence.EntityFramework.Configuration.Converters;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration;

public abstract class DomainDbContext(IDataProtectionProvider? dataProtectionProvider = null) : DbContext
{
    private readonly Queue<IDomainEvent> _queuedDomainEvents = new();
    public DbSet<Exercise> Exercises { get; set; } = null!;
    public DbSet<LoggedWorkout> LoggedWorkouts { get; set; } = null!;
    public DbSet<User> Users { get; set; } = null!;
    public DbSet<WorkoutTemplate> WorkoutTemplates { get; set; } = null!;
    public DbSet<ActivitySourceConnection> ActivitySourceConnections { get; set; } = null!;
    public DbSet<ImportBatch> ImportBatches { get; set; } = null!;
    public DbSet<BodyMeasurement> BodyMeasurements { get; set; } = null!;
    public DbSet<DailyActivity> DailyActivities { get; set; } = null!;
    public DbSet<SleepSession> SleepSessions { get; set; } = null!;
    public DbSet<HeartMetrics> HeartMetrics { get; set; } = null!;
    public DbSet<HeartRateDay> HeartRateDays { get; set; } = null!;
    public DbSet<InboxActivity> InboxActivities { get; set; } = null!;
    public DbSet<PublishedWorkout> PublishedWorkouts { get; set; } = null!;
    public DbSet<WellnessCheckIn> WellnessCheckIns { get; set; } = null!;
    public DbSet<SickPeriod> SickPeriods { get; set; } = null!;
    public DbSet<Injury> Injuries { get; set; } = null!;
    public DbSet<InsightFeedback> InsightFeedback { get; set; } = null!;
    public DbSet<AccessToken> AccessTokens { get; set; } = null!;
    public DbSet<PasswordReset> PasswordResets { get; set; } = null!;
    public DbSet<YearInReviewDelivery> YearInReviewDeliveries { get; set; } = null!;
    public DbSet<RecapDelivery> RecapDeliveries { get; set; } = null!;
    public DbSet<ActivityRoute> ActivityRoutes { get; set; } = null!;
    public DbSet<Food> Foods { get; set; } = null!;
    public DbSet<FoodDay> FoodDays { get; set; } = null!;
    public DbSet<WaterDay> WaterDays { get; set; } = null!;
    public DbSet<NutritionTargets> NutritionTargets { get; set; } = null!;
    public DbSet<SavedMeal> SavedMeals { get; set; } = null!;
    public DbSet<TrainingProgram> TrainingPrograms { get; set; } = null!;
    public DbSet<CardioFuel> CardioFuel { get; set; } = null!;
    public DbSet<ExpenditureHistory> ExpenditureHistories { get; set; } = null!;
    public DbSet<NutritionGoal> NutritionGoals { get; set; } = null!;
    public DbSet<CheckIn> CheckIns { get; set; } = null!;
    public DbSet<Goal> Goals { get; set; } = null!;

    /// <summary>Reference data for food search (USDA), not a domain aggregate: read by <see cref="GenericFoodDatabase"/>.</summary>
    public DbSet<GenericFood> GenericFoods { get; set; } = null!;

    /// <summary>Which dataset files are in <see cref="GenericFoods"/>, for <see cref="GenericFoodSeeder"/>.</summary>
    public DbSet<GenericFoodImport> GenericFoodImports { get; set; } = null!;

    /// <summary>Reference data: common meals (NHANES), read by <see cref="StoredMealIdeas"/>.</summary>
    public DbSet<MealIdeaRow> MealIdeas { get; set; } = null!;

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        base.ConfigureConventions(configurationBuilder);

        EntityIdConverter.AddConventions(configurationBuilder);
        SinglePropertyValueObjectConverter.AddConventions(configurationBuilder);
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.HasPostgresExtension("pg_trgm");   // trigram indexes for food search (#273)

        modelBuilder
            .ApplyConfiguration(new ExerciseConfiguration())
            .ApplyConfiguration(new LoggedWorkoutConfiguration())
            .ApplyConfiguration(new WorkoutTemplateConfiguration())
            .ApplyConfiguration(new UserConfiguration())
            .ApplyConfiguration(new ImportBatchConfiguration())
            .ApplyConfiguration(new BodyMeasurementConfiguration())
            .ApplyConfiguration(new DailyActivityConfiguration())
            .ApplyConfiguration(new SleepSessionConfiguration())
            .ApplyConfiguration(new HeartMetricsConfiguration())
            .ApplyConfiguration(new HeartRateDayConfiguration())
            .ApplyConfiguration(new InboxActivityConfiguration())
            .ApplyConfiguration(new PublishedWorkoutConfiguration())
            .ApplyConfiguration(new WellnessCheckInConfiguration())
            .ApplyConfiguration(new SickPeriodConfiguration())
            .ApplyConfiguration(new InjuryConfiguration())
            .ApplyConfiguration(new InsightFeedbackConfiguration())
            .ApplyConfiguration(new AccessTokenConfiguration())
            .ApplyConfiguration(new PasswordResetConfiguration())
            .ApplyConfiguration(new YearInReviewDeliveryConfiguration())
            .ApplyConfiguration(new RecapDeliveryConfiguration())
            .ApplyConfiguration(new ActivityRouteConfiguration())
            .ApplyConfiguration(new FoodConfiguration())
            .ApplyConfiguration(new FoodDayConfiguration())
            .ApplyConfiguration(new NutritionTargetsConfiguration())
            .ApplyConfiguration(new ExpenditureHistoryConfiguration())
            .ApplyConfiguration(new NutritionGoalConfiguration())
            .ApplyConfiguration(new CheckInConfiguration())
            .ApplyConfiguration(new SavedMealConfiguration())
            .ApplyConfiguration(new TrainingProgramConfiguration())
            .ApplyConfiguration(new CardioFuelConfiguration())
            .ApplyConfiguration(new GoalConfiguration())
            .ApplyConfiguration(new GenericFoodConfiguration())
            .ApplyConfiguration(new GenericFoodImportConfiguration())
            .ApplyConfiguration(new MealIdeaConfiguration())
            .ApplyConfiguration(new ActivitySourceConnectionConfiguration(
                dataProtectionProvider?.CreateProtector(ActivitySourceConnectionConfiguration.TokenPurpose),
                dataProtectionProvider?.CreateProtector(ActivitySourceConnectionConfiguration.LegacyGoogleTokenPurpose)));

        base.OnModelCreating(modelBuilder);
    }

    public void QueueDomainEvent(IEnumerable<IDomainEvent> domainEvents)
    {
        foreach (var domainEvent in domainEvents)
            _queuedDomainEvents.Enqueue(domainEvent);
    }

    public IReadOnlyCollection<IDomainEvent> GetQueuedDomainEvents()
    {
        return _queuedDomainEvents.ToList().AsReadOnly();
    }

    public void ClearQueuedDomainEvents()
    {
        _queuedDomainEvents.Clear();
    }
}

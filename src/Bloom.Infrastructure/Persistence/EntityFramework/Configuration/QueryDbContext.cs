using Bloom.Application.Contracts;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace Bloom.Infrastructure.Persistence.EntityFramework.Configuration;

public class QueryDbContext : DbContext
{
    public DbSet<ExerciseData> Exercises { get; set; } = null!;
    public DbSet<WorkoutTemplateData> WorkoutTemplates { get; set; } = null!;
    // No DbSet for logged workouts: LoggedWorkoutReads asks which kinds a read wants.
    public DbSet<UserData> Users { get; set; } = null!;
    public DbSet<WeighInData> WeighIns { get; set; } = null!;


    protected QueryDbContext()
    {
        ChangeTracker.QueryTrackingBehavior = QueryTrackingBehavior.NoTracking;
    }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder
            .ApplyConfiguration(new ExerciseDataConfiguration())
            .ApplyConfiguration(new WorkoutTemplateDataConfiguration())
            .ApplyConfiguration(new LoggedWorkoutDataConfiguration())
            .ApplyConfiguration(new UserDataConfiguration())
            .ApplyConfiguration(new WeighInDataConfiguration());

        base.OnModelCreating(modelBuilder);
    }
}

using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

namespace IntegrationTests;

internal static class TestData
{
    /// <summary>Unique per call so tests can share one database without colliding on unique indexes.</summary>
    public static User NewUser()
    {
        var tag = Guid.NewGuid().ToString("N")[..10];
        return User.Create($"{tag}@example.test", $"u{tag}", "hash", "Test", "User", 80m, 180, 4, new DateOnly(1995, 6, 1));
    }

    public static Exercise NewExercise(UserId owner) =>
        Exercise.CreateCustom(owner, $"Bench {Guid.NewGuid():N}"[..30], "Test exercise", ExerciseType.Strength, ["Chest", "Triceps"]);

    public static async Task<(User user, Exercise exercise)> SeedUserWithExercise(PostgresFixture db)
    {
        await using var ctx = db.NewDomainContext();
        var user = NewUser();
        var exercise = NewExercise(user.Id);
        await new UserRepository(ctx).Save(user);
        await new ExerciseRepository(ctx).Save(exercise);
        await ctx.SaveChangesAsync();
        return (user, exercise);
    }

    public static async Task Save(PostgresFixture db, Func<DomainDbContext, Task> save)
    {
        await using var ctx = db.NewDomainContext();
        await save(ctx);
        await ctx.SaveChangesAsync();
    }
}

using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.ActivitySources;

/// <summary>A user (Cardio &amp; routes on) with the catalog exercises activities map to, and a fake source.</summary>
public abstract class ActivitySourceTestBase : ApplicationTestBase
{
    protected const string ActivityId = "9001";
    protected const string AccountId = "42";

    protected readonly FakeActivitySource Source = new();
    protected readonly User User = Bloom.Domain.Users.User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 70m, 175, 3, new DateOnly(1990, 1, 1));

    protected ActivitySourceTestBase()
    {
        UserRepository.Save(User).GetAwaiter().GetResult();
        ExerciseRepository.Save(Exercise.Create("Outdoor Run", "A run outside.", ExerciseType.Cardio, ["Legs"])).GetAwaiter().GetResult();
        ExerciseRepository.Save(Exercise.Create("Road Cycling", "A ride on the road.", ExerciseType.Cardio, ["Legs"])).GetAwaiter().GetResult();
    }

    protected IEnumerable<IActivitySource> Sources => [Source];

    protected ActivityImporter Importer() =>
        new(new ActivityWorkoutMapper(ExerciseRepository, CreateLogger<ActivityWorkoutMapper>()), Routes, CreateLogger<ActivityImporter>());

    protected async Task<ActivitySourceConnection> Connect()
    {
        var connection = ActivitySourceConnection.Create(User.Id, Source.Name, AccountId, "access", "refresh", DateTime.UtcNow.AddHours(1), "Athlete");
        // A new connection asks first; these tests are about importing, so log everything unless a test sets its own rules.
        connection.SetInboxRules(InboxMode.Auto, 0, []);
        connection.ReviewOverlaps(false);
        await ActivitySourceConnectionRepository.Save(connection);
        return connection;
    }

    protected void TurnCardioOff() => User.UpdatePreferences(new PreferenceChanges { CardioModule = false });

    protected static SourceActivity Activity(string name = "Morning Run", string exercise = "Outdoor Run", string id = ActivityId, DateTime? start = null) =>
        new(id, name, exercise, start ?? new DateTime(2026, 5, 1, 7, 0, 0, DateTimeKind.Utc), 1900, 1800, 5000);

    protected async Task<LoggedWorkout?> ImportedWorkout(string id = ActivityId)
    {
        var found = await LoggedWorkoutRepository.ByExternalId(User.Id, ActivityWorkoutMapper.ExternalId(Source.Name, id));
        return found.HasValue ? found.Value : null;
    }
}

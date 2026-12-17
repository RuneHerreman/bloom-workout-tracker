using Bloom.Application.Contracts;
using Bloom.Application.LoggedWorkouts;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using UnitTests.Application.Exercises;
using UnitTests.Application.Mocks;
using UnitTests.Application.Users;

namespace UnitTests.Application.LoggedWorkouts;

public sealed class GetExerciseHistoryTests
{
    private static readonly Guid User = Guid.NewGuid();
    private static readonly Guid Squat = Guid.NewGuid();
    private static readonly Guid Front = Guid.NewGuid();
    private static readonly Guid Bench = Guid.NewGuid();
    private static readonly Guid Theirs = Guid.NewGuid();

    private static readonly ExerciseData[] Catalog =
    [
        new() { Id = Squat, Name = "Squat", Type = "Strength" },
        new() { Id = Front, Name = "Front Squat", Type = "Strength" },
        new() { Id = Bench, Name = "Bench Press", Type = "Strength" },
        new() { Id = Theirs, Name = "Secret Squat", Type = "Strength", OwnerUserId = Guid.NewGuid() },
    ];

    private static TrainingSetData Set(Guid workout, int day, int reps, decimal kg, SetMarker? marker = null) =>
        new(workout, new DateTime(2026, 12, day, 18, 0, 0, DateTimeKind.Utc), Squat, ExerciseType.Strength, marker, reps, null,
            new WeightData { Value = kg, Unit = WeightUnit.Kg }, null, null);

    private static Task<GetExerciseHistoryOutput> History(string name, params TrainingSetData[] sets) =>
        new GetExerciseHistory(StubCurrentUser.With(User), new FakeTrainingSetsQuery(sets), new MockSearchExerciseCatalogQuery(Catalog))
            .Execute(new GetExerciseHistoryInput(name));

    [Fact]
    public async Task Back_squat_means_the_squat_with_top_set_and_estimate_per_session()
    {
        Guid older = Guid.NewGuid(), newer = Guid.NewGuid();

        var output = await History("Back Squat",
            Set(older, 1, 5, 100), Set(newer, 3, 8, 90), Set(newer, 3, 3, 110), Set(newer, 3, 5, 140, SetMarker.WarmUp));

        Assert.Equal("Squat", output.Exercise);
        Assert.Equal([newer, older], output.Sessions.Select(s => s.WorkoutId));
        Assert.Equal(new TopSetData(110, 3, null), output.Sessions[0].TopSet);
        Assert.Equal(2, output.Sessions[0].Sets); // the warm-up doesn't count
        Assert.True(output.Sessions[0].E1rmKg > 110);
    }

    [Fact]
    public async Task An_unclear_name_returns_candidates_without_other_peoples_exercises()
    {
        var output = await History("Squ");

        Assert.Null(output.Exercise);
        Assert.Equal(["Squat", "Front Squat"], output.Candidates);
    }
}

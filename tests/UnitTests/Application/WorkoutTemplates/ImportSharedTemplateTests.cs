using Bloom.Application.Contracts;
using Bloom.Application.WorkoutTemplates;
using Bloom.Domain.Exercises;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Exercises;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.WorkoutTemplates;

public sealed class ImportSharedTemplateTests : ApplicationTestBase
{
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 72.5m, 180, 4, new DateOnly(1990, 1, 1));
    private readonly Guid _bench = Guid.NewGuid();
    private readonly Guid _theirs = Guid.NewGuid();
    private readonly List<ExerciseData> _visible = [];

    public ImportSharedTemplateTests() =>
        _visible.Add(new ExerciseData { Id = _bench, Name = "Bench Press", Type = "Strength" });

    private async Task<ImportSharedTemplate> UseCase()
    {
        await UserRepository.Save(_user);
        return new ImportSharedTemplate(UnitOfWork, StubCurrentUser.With(_user.Id),
            new MockSearchExerciseCatalogQuery(_visible), CreateLogger<ImportSharedTemplate>());
    }

    private ImportSharedTemplateInput File(bool preview = false, int version = 1, string customName = "Zercher Squat")
    {
        static TemplateExerciseInput Planned(Guid id, int order) => new(id, order,
            [new PlannedSetInput("Strength", 1, 8, null, null, null, 2)], "slow", ["Belt"], new ExerciseGroupInput("A", order));

        return new(version, "Push Day", [Planned(_theirs, 2), Planned(_bench, 1)],
            [new(_bench, "Bench Press")],
            [new(_theirs, customName, "Bar in the elbows", "Strength", ["Quads"], null)],
            preview);
    }

    private async Task<WorkoutTemplate> Saved(Guid? id) =>
        (await WorkoutTemplateRepository.ById(EntityId.New<WorkoutTemplateId>(id!.Value))).Value;

    [Fact]
    public async Task Execute_CreatesTheTemplateAndTheMissingCustomExercise()
    {
        var output = await (await UseCase()).Execute(File());

        Assert.Equal([("Bench Press", false), ("Zercher Squat", true)], output.Exercises.Select(e => (e.Name, e.IsNew)));
        var exercises = (await Saved(output.WorkoutTemplateId)).TemplateExercises;
        Assert.Equal(_bench, exercises[0].ExerciseId.Value);
        Assert.Equal("A2", exercises[1].Group!.Label);
        Assert.Equal(2, exercises[1].Sets[0].Rir);
        Assert.Equal(["Belt"], exercises[1].Gear);
        var created = (await ExerciseRepository.ById(exercises[1].ExerciseId)).Value;
        Assert.Equal(_user.Id, created.OwnerUserId);
    }

    [Fact]
    public async Task Execute_UsesYourOwnExerciseWithTheSameNameAndType()
    {
        var mine = Guid.NewGuid();
        _visible.Add(new ExerciseData { Id = mine, Name = "zercher squat", Type = "Strength", OwnerUserId = _user.Id.Value });
        var useCase = await UseCase();

        var output = await useCase.Execute(File());

        Assert.False(output.Exercises[1].IsNew);
        Assert.Equal(mine, (await Saved(output.WorkoutTemplateId)).TemplateExercises[1].ExerciseId.Value);
    }

    [Fact]
    public async Task Execute_SuffixesANameTheCatalogAlreadyHas()
    {
        var output = await (await UseCase()).Execute(File(customName: "Bench Press"));

        Assert.Equal("Bench Press (shared)", output.Exercises[1].Name);
    }

    [Fact]
    public async Task Execute_Preview_SavesNothing()
    {
        var output = await (await UseCase()).Execute(File(preview: true));

        Assert.Null(output.WorkoutTemplateId);
        Assert.True(output.Exercises[1].IsNew);
        Assert.False((await ExerciseRepository.ByName("Zercher Squat")).HasValue);
    }

    [Fact]
    public async Task Execute_MissingCatalogExercise_NamesItAndSavesNothing()
    {
        _visible.Clear();
        var useCase = await UseCase();

        var error = await Assert.ThrowsAsync<InvalidWorkoutTemplateException>(() => useCase.Execute(File()));

        Assert.Contains("Bench Press", error.Message);
        Assert.False((await ExerciseRepository.ByName("Zercher Squat")).HasValue);
    }

    [Fact]
    public async Task Execute_NewerVersion_Throws()
    {
        var useCase = await UseCase();

        var error = await Assert.ThrowsAsync<InvalidWorkoutTemplateException>(() => useCase.Execute(File(version: 2)));

        Assert.Contains("newer version", error.Message);
    }
}

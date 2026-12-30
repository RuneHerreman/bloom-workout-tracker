using System.Linq.Expressions;
using Bloom.Application.Contracts;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Injuries;
using Bloom.Domain.Exercises;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Injuries;
using Bloom.Domain.Injuries.Enums;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Injuries;

/// <summary>Marking an injury and the exercises to avoid (#396).</summary>
public sealed class InjuryTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 30);

    private sealed class Clock : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => new(Today.ToDateTime(new TimeOnly(12, 0)), TimeSpan.Zero);
    }

    private sealed class Catalog(List<ExerciseData> data) : ISearchExerciseCatalogQuery
    {
        public Task<IReadOnlyList<ExerciseData>> Fetch(Expression<Func<ExerciseData, bool>> filter, CancellationToken ct = default) =>
            Task.FromResult<IReadOnlyList<ExerciseData>>([.. data.Where(filter.Compile())]);
    }

    private sealed class Templates(List<WorkoutTemplateData> data) : IFindWorkoutTemplatesQuery
    {
        public Task<IReadOnlyList<WorkoutTemplateData>> Fetch(Expression<Func<WorkoutTemplateData, bool>> filter, CancellationToken ct = default) =>
            Task.FromResult<IReadOnlyList<WorkoutTemplateData>>([.. data.Where(filter.Compile())]);
    }

    private static ExerciseData Exercise(string name, string[] main, string[]? helpers = null, Guid? owner = null, string? discipline = null) => new()
    {
        Id = Guid.NewGuid(),
        Name = name,
        Type = discipline is null ? "Strength" : "Cardio",
        OwnerUserId = owner,
        Discipline = discipline,
        TargetMuscles = [.. main.Select(m => new TargetMuscleData(m, true)), .. (helpers ?? []).Select(m => new TargetMuscleData(m))],
    };

    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
    private readonly ExerciseData _bench = Exercise("Bench press", ["Chest"], ["Triceps", "Front delts"]);
    private readonly ExerciseData _squat = Exercise("Squat", ["Quads", "Glutes"], ["Lower back"]);
    private readonly ExerciseData _dips = Exercise("Dips", ["Chest", "Triceps"]);
    private readonly ExerciseData _swim = Exercise("Swim", [], discipline: "Swim");
    private readonly ExerciseData _own;
    private readonly ExerciseData _unknown;
    private readonly List<ExerciseData> _catalog;
    private readonly List<WorkoutTemplateData> _templates = [];
    private readonly FakeTrainingSetsQuery _sets = new();

    public InjuryTests()
    {
        _own = Exercise("My raise", ["Side delts"], owner: _user.Id.Value);
        _unknown = Exercise("My thing", [], owner: _user.Id.Value);
        _catalog = [_bench, _squat, _dips, _swim, _own, _unknown, Exercise("Someone's press", ["Chest"], owner: Guid.NewGuid())];
        _ = UserRepository.Save(_user);
    }

    private StubCurrentUser Me => StubCurrentUser.With(_user.Id);

    private async Task<InjuryData> Save(string area = "Shoulder", Guid? id = null, string? side = null, DateOnly? start = null, DateOnly? end = null, Guid[]? avoid = null, Guid[]? fine = null) =>
        (await new SaveInjury(UnitOfWork, Me, new Catalog(_catalog), new Clock()).Execute(new SaveInjuryInput(id, area, side, start ?? Today, end, avoid ?? [], fine ?? []))).Injury;

    private async Task<IReadOnlyList<InjuryData>> All() =>
        (await new GetInjuries(UnitOfWork, Me, new Catalog(_catalog)).Execute(new GetInjuriesInput())).Injuries;

    private async Task<IReadOnlyList<Guid>> Suggest(string area) =>
        (await new SuggestInjuryExercises(UnitOfWork, Me, new Catalog(_catalog), new Templates(_templates), _sets, new Clock()).Execute(new SuggestInjuryExercisesInput(area))).ExerciseIds;

    [Fact]
    public void Every_area_only_names_muscles_that_exist() => Assert.All(InjuryAreas.MusclesUsed, m => Assert.True(MuscleTree.IsKnown(m), m));

    [Theory]
    [InlineData(InjuryArea.Knee, "Quads", false, true)]
    [InlineData(InjuryArea.Knee, "Biceps", true, false)]
    [InlineData(InjuryArea.Elbow, "Triceps", true, true)]
    [InlineData(InjuryArea.Elbow, "Triceps", false, false)]
    [InlineData(InjuryArea.LowerBack, "Lower back", false, true)]
    public void An_area_is_recognised_by_muscles(InjuryArea area, string muscle, bool main, bool affects) =>
        Assert.Equal(affects, InjuryAreas.ProbablyAffects(area, [(muscle, main)], null));

    [Fact]
    public void Every_area_recognises_something_and_nothing_known_is_never_recognised()
    {
        foreach (var area in Enum.GetValues<InjuryArea>())
        {
            Assert.Contains(MuscleTree.Areas.SelectMany(a => a.Muscles.Append(a.Area)), m => InjuryAreas.ProbablyAffects(area, [(m, true)], null));
            Assert.False(InjuryAreas.ProbablyAffects(area, [], null));
            Assert.False(InjuryAreas.ProbablyAffects(area, [("Something of mine", true)], null));
        }
        Assert.True(InjuryAreas.ProbablyAffects(InjuryArea.Knee, [], CardioDiscipline.Run));
        Assert.False(InjuryAreas.ProbablyAffects(InjuryArea.Shoulder, [], CardioDiscipline.Run));
    }

    [Fact]
    public async Task Only_the_exercises_I_do_are_suggested()
    {
        // My own one always; the others once they're in a template or logged this year.
        Assert.Equal([_own.Id], await Suggest("Shoulder"));

        _templates.Add(new WorkoutTemplateData { Id = Guid.NewGuid(), UserId = _user.Id.Value, TemplateExercises = [new TemplateExerciseData { ExerciseId = _bench.Id }, new TemplateExerciseData { ExerciseId = _squat.Id }] });
        _sets.Sets.Add(new TrainingSetData(Guid.NewGuid(), Today.AddDays(-20).ToDateTime(new TimeOnly(9, 0), DateTimeKind.Utc), _swim.Id, ExerciseType.Cardio, null, null, null, null, null, null));
        Assert.Equal(new[] { _bench.Id, _swim.Id, _own.Id }.ToHashSet(), (await Suggest("Shoulder")).ToHashSet());
        Assert.DoesNotContain(_unknown.Id, await Suggest("Shoulder"));
        Assert.Equal([_squat.Id], await Suggest("Knee"));
        await Assert.ThrowsAsync<InvalidInjuryException>(() => Suggest("Soul"));
    }

    [Fact]
    public async Task My_list_wins_and_the_rest_the_area_affects_is_no_swap()
    {
        // The bench is fine for me; my unknown exercise isn't.
        var injury = await Save(side: "Left", avoid: [_own.Id, _unknown.Id], fine: [_bench.Id, _own.Id]);

        Assert.Equal(("Shoulder", "Left"), (injury.Area, injury.Side));
        Assert.Equal([_own.Id, _unknown.Id], injury.Avoid);
        Assert.Equal([_bench.Id], injury.Fine);
        Assert.Equal([_dips.Id, _swim.Id], injury.NotAsSwap);
        Assert.Equal(injury.NotAsSwap, Assert.Single(await All()).NotAsSwap);
    }

    [Fact]
    public async Task Two_at_once_both_count_and_ending_one_keeps_it_in_the_history()
    {
        var shoulder = await Save(avoid: [_bench.Id]);
        await Save("Knee", start: Today.AddDays(-3), avoid: [_squat.Id]);
        var set = new InjurySet(await InjuryRepository.ForUser(_user.Id));
        Assert.True(set.Affects(_bench.Id, Today) && set.Affects(_squat.Id, Today));
        Assert.False(set.Affects(_bench.Id, Today.AddDays(-1)));

        await Save(id: shoulder.Id, end: Today, avoid: [_bench.Id]);
        var all = await All();
        Assert.Equal(2, all.Count);
        var ended = all.Single(i => i.Id == shoulder.Id);
        Assert.Equal(Today, ended.End);
        Assert.Empty(ended.NotAsSwap);
        set = new InjurySet(await InjuryRepository.ForUser(_user.Id));
        Assert.True(set.Affects(_bench.Id, Today));
        Assert.False(set.Affects(_bench.Id, Today.AddDays(1)));
    }

    [Fact]
    public async Task What_can_not_be_is_refused()
    {
        await Assert.ThrowsAsync<InvalidInjuryException>(() => Save("Soul"));
        await Assert.ThrowsAsync<InvalidInjuryException>(() => Save("1"));
        await Assert.ThrowsAsync<InvalidInjuryException>(() => Save(side: "Middle"));
        await Assert.ThrowsAsync<InvalidInjuryException>(() => Save("Neck", side: "Left"));
        await Assert.ThrowsAsync<InvalidInjuryException>(() => Save(end: Today.AddDays(-1)));
        await Assert.ThrowsAsync<InvalidInjuryException>(() => Save(start: Today.AddDays(2)));
        await Assert.ThrowsAsync<InvalidInjuryException>(() => Save(avoid: [Guid.Empty]));
        Assert.Empty(await All());
    }

    [Fact]
    public async Task Someone_elses_is_missing_and_off_hides_without_deleting()
    {
        var theirs = Injury.Create(new UserId(Guid.NewGuid()), InjuryArea.Knee, null, Today, null, []);
        await InjuryRepository.Save(theirs);
        await Assert.ThrowsAsync<InjuryNotFoundException>(() => Save("Knee", id: theirs.Id.Value));
        await Assert.ThrowsAsync<InjuryNotFoundException>(() => new DeleteInjury(UnitOfWork, Me).Execute(new DeleteInjuryInput(theirs.Id.Value)));

        var mine = await Save(avoid: [_bench.Id]);
        _user.UpdatePreferences(new PreferenceChanges { SickDaysModule = false });
        Assert.Empty(await All());
        await Assert.ThrowsAsync<SickDaysOffException>(() => Save());
        await Assert.ThrowsAsync<SickDaysOffException>(() => Suggest("Knee"));
        _user.UpdatePreferences(new PreferenceChanges { SickDaysModule = true });
        Assert.Equal(mine.Id, Assert.Single(await All()).Id);

        await new DeleteInjury(UnitOfWork, Me).Execute(new DeleteInjuryInput(mine.Id));
        Assert.Empty(await All());
    }
}

using Bloom.Application.Contracts;
using Bloom.Application.Predictions;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Injuries;
using Bloom.Domain.Injuries.Enums;
using Bloom.Domain.Injuries.ValueObjects;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Predictions;

/// <summary>Where a lift is heading (#92): the fit, its band, the backtest and the toggle.</summary>
public sealed class LiftPredictionTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private static readonly Guid Squat = Guid.NewGuid();
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
    private readonly FakeTrainingSetsQuery _query = new();

    /// <summary>Twice a week for <paramref name="weeks"/> weeks up to today, singles to failure.</summary>
    private void Train(int weeks, Func<int, double> kg, int endDaysAgo = 0)
    {
        for (var i = 0; i < weeks * 2; i++)
        {
            var at = Today.AddDays(-endDaysAgo - (weeks * 2 - 1 - i) * 7 / 2).ToDateTime(new TimeOnly(18, 0), DateTimeKind.Utc);
            _query.Sets.Add(new TrainingSetData(Guid.NewGuid(), at, Squat, ExerciseType.Strength, null, 1, 0, new WeightData { Value = (decimal)kg(i) }, null, null));
        }
    }

    private async Task<LiftPredictionData?> Get()
    {
        await UserRepository.Save(_user);
        return (await new GetLiftPrediction(UnitOfWork, StubCurrentUser.With(_user.Id), _query).Execute(new GetLiftPredictionInput(Squat, Today))).Prediction;
    }

    [Fact]
    public async Task A_bodyweight_lift_is_predicted_by_its_total_load()
    {
        // Logged as 20 kg and up on top of 80 kg of body weight.
        Train(30, i => 20 + i * 0.5 + Wobble(i));
        var sets = _query.Sets.ToList();
        _query.Sets.Clear();
        foreach (var s in sets) _query.Sets.Add(s with { LoadKg = 80 + s.Weight!.Value });

        Assert.InRange((await Get())!.Days[0].Kg, 126, 132);
    }

    private static double Wobble(int i) => (i % 5 - 2) * 0.8;

    [Fact]
    public async Task A_history_gives_a_band_and_the_typical_error()
    {
        Train(30, i => 100 + i * 0.5 + Wobble(i));

        var p = (await Get())!;

        Assert.Equal(TrendProjection.HorizonDays + 1, p.Days.Count);
        Assert.Equal((Today, Today.AddDays(84)), (p.Days[0].Date, p.Days[^1].Date));
        Assert.All(p.Days, d => Assert.True(d.LowKg < d.Kg && d.Kg < d.HighKg));
        Assert.InRange(p.Days[0].Kg, 126, 132);
        Assert.True(p.Days[^1].Kg > p.Days[0].Kg);
        // Further ahead is less certain, and gains slow down.
        Assert.True(p.Days[^1].HighKg - p.Days[^1].LowKg > p.Days[0].HighKg - p.Days[0].LowKg);
        Assert.True(p.Days[84].Kg - p.Days[42].Kg < p.Days[42].Kg - p.Days[0].Kg);
        Assert.InRange(p.TypicalErrorKg!.Value, 0.1, 4);
        Assert.True(p.TypicalErrorPct > 0 && p.Checks >= TrendProjection.MinChecks);
    }

    [Fact]
    public async Task One_odd_session_doesnt_pull_the_line()
    {
        Train(12, i => 100 + Wobble(i));
        var before = (await Get())!.Days[^1].Kg;
        _query.Sets[^2] = _query.Sets[^2] with { Weight = new WeightData { Value = 40 } };
        Assert.Equal(before, (await Get())!.Days[^1].Kg, 2.0);
    }

    [Fact]
    public async Task Light_weeks_with_an_injury_say_nothing_about_where_the_lift_is_heading()
    {
        Train(20, i => i >= 34 ? 60 : 100 + i * 0.5 + Wobble(i));
        var light = _query.Sets[34].Day;
        var pulled = (await Get())!.Days[0].Kg;

        await InjuryRepository.Save(Injury.Create(_user.Id, InjuryArea.Knee, null, light, null, [InjuryExercise.Create(Guid.NewGuid(), avoid: true)]));
        Assert.Equal(pulled, (await Get())!.Days[0].Kg);

        await InjuryRepository.Save(Injury.Create(_user.Id, InjuryArea.Knee, null, light, null, [InjuryExercise.Create(Squat, avoid: true)]));
        Assert.True((await Get())!.Days[0].Kg > pulled + 5);
    }

    [Fact]
    public async Task Too_little_too_old_or_too_short_a_history_predicts_nothing()
    {
        Train(4, i => 100 + i);
        Assert.Null(await Get());
        _query.Sets.Clear();
        Train(20, i => 100 + i, endDaysAgo: 40);
        Assert.Null(await Get());
    }

    [Fact]
    public async Task Twelve_weeks_predict_but_cant_be_checked_yet()
    {
        Train(11, i => 100 + i * 0.3 + Wobble(i));
        var p = (await Get())!;
        Assert.Equal((null, null, 0), (p.TypicalErrorKg, p.TypicalErrorPct, p.Checks));
    }

    [Fact]
    public void The_backtest_only_knows_what_was_known_then()
    {
        // Flat, and 10% heavier from two weeks ago on: nothing before saw that coming.
        List<TrendPoint> points = [.. Enumerable.Range(0, 60).Select(i => new TrendPoint(Today.AddDays(-(59 - i) * 3), i >= 55 ? 110 : 100))];
        var flat = TrendProjection.Backtest([.. points.Take(55)], Today)!;
        Assert.Equal(0, flat.TypicalError, 0.001);
        Assert.Equal(10, Math.Abs(TrendProjection.Fit(points, Today.AddDays(-28))!.At(Today) - 110), 0.001);
    }

    [Fact]
    public async Task There_is_nothing_with_Predictions_off()
    {
        Train(20, i => 100 + i);
        _user.UpdatePreferences(new PreferenceChanges { Predictions = false });
        Assert.Null(await Get());
        Assert.Equal(0, _query.Calls);
        _user.UpdatePreferences(new PreferenceChanges { Predictions = true });
        Assert.NotNull(await Get());
    }
}

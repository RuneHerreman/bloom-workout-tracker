using Bloom.Application.Contracts;
using Bloom.Application.Health;
using Bloom.Application.Insights;
using Bloom.Application.TrainingLoad;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Health;
using Bloom.Domain.Insights;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Insights;

/// <summary>Dismissing and rating insights, and the note on one session (#91).</summary>
public sealed class InsightFeedbackTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);
    private static readonly Guid Squat = Guid.NewGuid();
    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
    private readonly FakeTrainingSetsQuery _sets = new();

    private Guid Lift(DateOnly date, double kg)
    {
        var id = Guid.NewGuid();
        _sets.Sets.Add(new TrainingSetData(id, date.ToDateTime(new TimeOnly(18, 0), DateTimeKind.Utc), Squat, ExerciseType.Strength, null,
            1, 0, new WeightData { Value = (decimal)kg }, null, null));
        return id;
    }

    /// <summary>Every third day a session, stronger by this much per hour slept.</summary>
    private async Task StrongerWithSleep(double perHour = 0.02, bool withSleep = true)
    {
        for (var i = 0; i < 60; i++)
        {
            var (date, hours) = (Today.AddDays(-3 * (59 - i)), 6 + i * 7 % 4);
            var woke = date.ToDateTime(new TimeOnly(7, 0), DateTimeKind.Utc);
            if (withSleep) await SleepSessionRepository.Save(SleepSession.Create(_user.Id, HealthDataSource.Oura, $"n{i}", woke.AddHours(-10), woke, 0, hours * 60));
            Lift(date, 100 * (1 + perHour * hours) * (1 + (i * 3 % 5 - 2) * 0.004));
        }
    }

    private async Task<IReadOnlyList<InsightData>> Insights()
    {
        await UserRepository.Save(_user);
        var me = StubCurrentUser.With(_user.Id);
        return (await new GetAssociations(UnitOfWork, me, _sets, new GetTrainingLoad(UnitOfWork, me, new FakeTrainingSessionsQuery(), new TrainingLoadOptions()), new ReadinessOptions())
            .Execute(new GetAssociationsInput(Today))).Associations!.Insights;
    }

    private Task Say(InsightData i, bool? useful, bool dismiss) => new SaveInsightFeedback(UnitOfWork, StubCurrentUser.With(_user.Id))
        .Execute(new SaveInsightFeedbackInput(i.Outcome, i.Predictor, useful, dismiss ? new InsightDismissal(i.Low, i.High, i.Step) : null));

    private async Task<WorkoutInsightData?> Note(Guid workout)
    {
        await UserRepository.Save(_user);
        return (await new GetWorkoutInsight(UnitOfWork, StubCurrentUser.With(_user.Id), _sets, new ReadinessOptions())
            .Execute(new GetWorkoutInsightInput(workout))).Insight;
    }

    [Fact]
    public async Task An_insight_comes_with_its_topic_and_the_days_behind_it()
    {
        await StrongerWithSleep();
        var i = Assert.Single(await Insights());

        Assert.Equal((InsightTopic.Sleep, null), (i.Topic, i.Useful));
        Assert.Equal(i.Days, i.Points.Count);
        Assert.Equal((i.From, i.To), (i.Points[0].Date, i.Points[^1].Date));
        // The days show the effect: more sleep than usual, stronger than usual.
        Assert.True(i.Points.Where(p => p.X > 0.5).Average(p => p.Y) > i.Points.Where(p => p.X < -0.5).Average(p => p.Y) + 2);
    }

    [Fact]
    public async Task A_dismissed_insight_stays_hidden_until_undone()
    {
        await StrongerWithSleep();
        var i = Assert.Single(await Insights());
        await Say(i, null, dismiss: true);
        Assert.Empty(await Insights());
        Assert.Empty(await Insights());

        await Say(i, true, dismiss: false);
        Assert.True(Assert.Single(await Insights()).Useful);
        Assert.Single(await InsightFeedbackRepository.ForUser(_user.Id));
    }

    [Fact]
    public async Task A_dismissed_insight_returns_when_the_effect_leaves_its_interval()
    {
        await StrongerWithSleep();
        await Say(Assert.Single(await Insights()), null, dismiss: true);

        _sets.Sets.Clear();
        await StrongerWithSleep(0.06, withSleep: false);
        Assert.Contains(await Insights(), i => i.Predictor == "SleepLastNight");
    }

    [Fact]
    public async Task Someone_elses_dismissal_hides_nothing()
    {
        await StrongerWithSleep();
        var other = InsightFeedback.Create(new UserId(Guid.NewGuid()), "Strength", "SleepLastNight");
        other.Dismiss(-100, 100);
        await InsightFeedbackRepository.Save(other);
        Assert.Single(await Insights());
    }

    [Theory]
    [InlineData("Strength", "Moon", 1, 2)]
    [InlineData("Juggling", "SleepLastNight", 1, 2)]
    [InlineData("Strength", "SleepLastNight", 2, 1)]
    [InlineData("Strength", "SleepLastNight", double.NaN, 1)]
    public async Task Feedback_on_nothing_is_refused(string outcome, string predictor, double low, double high)
    {
        await UserRepository.Save(_user);
        await Assert.ThrowsAsync<BloomGeneralException>(() => new SaveInsightFeedback(UnitOfWork, StubCurrentUser.With(_user.Id))
            .Execute(new SaveInsightFeedbackInput(outcome, predictor, null, new InsightDismissal(low, high, 1))));
    }

    /// <summary>Getting 0.2% stronger per session with a little noise, and the last session this much above that.</summary>
    private Guid Sessions(int count, double last)
    {
        Guid id = default;
        for (var i = 0; i < count; i++)
            id = Lift(Today.AddDays(-3 * (count - 1 - i)), 100 * (1 + i * 0.002) * (i == count - 1 ? last : 1 + (i * 7 % 5 - 2) * 0.004));
        return id;
    }

    [Fact]
    public async Task A_session_is_compared_with_the_trend_going_into_it()
    {
        var workout = Sessions(30, 1.04);
        var note = (await Note(workout))!;
        Assert.Equal(Squat, note.ExerciseId);
        Assert.InRange(note.Percent, 2.5, 5.5);
        Assert.InRange(note.Spread, 0.1, 2);
        Assert.Equal((18, null), (note.Days, note.Hrv));

        // What is logged later doesn't change it.
        Lift(Today.AddDays(1), 115);
        Assert.Equal(note, await Note(workout));
    }

    [Fact]
    public async Task A_session_without_enough_before_it_says_nothing()
    {
        Assert.Null(await Note(Sessions(6, 1.04)));
        Assert.Null(await Note(Guid.NewGuid()));
    }

    [Fact]
    public async Task A_session_shows_hrv_unless_its_topic_is_off()
    {
        var workout = Sessions(30, 1);
        for (var ago = 0; ago < 60; ago++)
            await HeartMetricsRepository.Save(HeartMetrics.Create(_user.Id, Today.AddDays(-ago), HealthDataSource.Oura, $"h{ago}", null, 60 + ago % 2 * 10));
        Assert.NotNull((await Note(workout))!.Hrv);
        _user.UpdatePreferences(new PreferenceChanges { MutedInsightTopics = [InsightTopic.Hrv] });
        Assert.Null((await Note(workout))!.Hrv);
    }

    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public async Task Switched_off_a_session_says_nothing_and_fetches_nothing(bool science, bool insights)
    {
        var workout = Sessions(30, 1.04);
        _user.UpdatePreferences(new PreferenceChanges { TrainingScienceModule = science, Insights = insights });
        Assert.Null(await Note(workout));
        Assert.Equal(0, _sets.Calls);
    }
}

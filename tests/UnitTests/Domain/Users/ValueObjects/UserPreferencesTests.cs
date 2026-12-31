using System.Reflection;
using Bloom.Domain.Users;
using Bloom.Domain.Users.DomainEvents;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;

namespace UnitTests.Domain.Users.ValueObjects;

public sealed class UserPreferencesTests
{
    [Fact]
    public void Default_turns_everything_on_except_recap_emails_check_in_and_adjusted_suggestions()
    {
        var d = UserPreferences.Default;

        Assert.True(d.CardioModule && d.HealthDataModule && d.NutritionModule && d.TrainingScienceModule
                    && d.GoalsModule && d.ProgressPhotosModule && d.LeaderboardModule && d.EverydayActivityModule && d.SickDaysModule);
        Assert.True(d.Insights && d.Predictions && d.PrCelebrations && d.ReadinessCard && d.LastSessionPlaceholders);
        Assert.Empty(d.MutedInsightTopics);
        Assert.True(d.QuickLog && d.VoiceInput && d.RecentFoodsFirst && d.DetailedNutrients);
        Assert.True(d.GoalReachedNotification);
        Assert.False(d.ConnectionProblemNotification);
        Assert.Equal(PromptFrequency.Always, d.SessionRpePrompt);
        Assert.False(d.HideSensitiveNumbers);
        Assert.True(d.ExpenditureEstimate);
        Assert.True(d.EnergyBalance);
        Assert.True(d.WeeklyCheckIn);
        Assert.True(d.NutrientTargets);
        Assert.True(d.TrainingDayTargets);
        Assert.True(d.SubstituteHeartRate);
        Assert.True(d.Vo2MaxEstimate);
        Assert.Equal(RecoverySpeed.Normal, d.RecoverySpeed);
        Assert.True(d.SleepTiming);
        Assert.True(d.LastingChanges);

        // The opt-in ones.
        Assert.False(d.UnusualNights);
        Assert.True(d.ReadinessSwaps);
        Assert.False(d.WeeklyRecapEmail);
        Assert.False(d.MonthlyRecapEmail);
        Assert.False(d.YearInReviewEmail);
        Assert.False(d.CheckInEmail);
        Assert.Equal(PromptFrequency.Never, d.ReadinessCheckIn);
        Assert.False(d.AskAboutSickDays);
        Assert.False(d.AdjustedWeightSuggestions);
        Assert.False(d.FillHeartRateGaps);
        Assert.False(d.SetHeartRate);
        Assert.False(d.PeerComparison);
        Assert.False(d.EverydayInLogbook);
        Assert.Equal((6, 23), (d.FoodTimelineFrom, d.FoodTimelineTo));
    }

    [Theory]
    [InlineData(23, null)]
    [InlineData(null, 3)]
    [InlineData(-1, null)]
    [InlineData(null, 24)]
    public void The_food_timeline_starts_before_it_ends_within_the_day(int? from, int? to) =>
        Assert.Throws<ArgumentException>(() => UserPreferences.Default.Apply(new PreferenceChanges { FoodTimelineFrom = from, FoodTimelineTo = to }));

    [Fact]
    public void Apply_changes_only_the_settings_that_are_present()
    {
        var next = UserPreferences.Default.Apply(new PreferenceChanges { NutritionModule = false, WeeklyRecapEmail = true });

        Assert.False(next.NutritionModule);
        Assert.True(next.WeeklyRecapEmail);
        Assert.True(next.CardioModule);
        Assert.False(next.MonthlyRecapEmail);
    }

    [Fact]
    public void Track_distance_is_on_by_default_and_can_be_turned_off()
    {
        Assert.True(UserPreferences.Default.TrackDistance);
        var off = UserPreferences.Default.Apply(new PreferenceChanges { TrackDistance = false });
        Assert.False(off.TrackDistance);
        Assert.True(off.Apply(new PreferenceChanges()).TrackDistance is false);
    }

    [Fact]
    public void Voice_input_is_on_by_default_and_can_be_turned_off_and_on()
    {
        Assert.True(UserPreferences.Default.VoiceInput);

        var off = UserPreferences.Default.Apply(new PreferenceChanges { VoiceInput = false });
        Assert.False(off.VoiceInput);
        Assert.True(off.QuickLog);
        Assert.True(off.Apply(new PreferenceChanges { VoiceInput = true }).VoiceInput);
    }

    [Fact]
    public void Apply_replaces_the_muted_topics()
    {
        var muted = UserPreferences.Default.Apply(new PreferenceChanges { MutedInsightTopics = [InsightTopic.Sleep, InsightTopic.Sleep, InsightTopic.Hrv] });
        var cleared = muted.Apply(new PreferenceChanges { MutedInsightTopics = [] });

        Assert.Equal([InsightTopic.Sleep, InsightTopic.Hrv], muted.MutedInsightTopics.Order());
        Assert.Empty(cleared.MutedInsightTopics);
    }

    [Fact]
    public void Dashboard_starts_calm_with_calories_training_and_sleep_rings()
    {
        var d = UserPreferences.Default;

        Assert.Equal([DashboardCard.KeyLifts, DashboardCard.TrainingFocus], d.HiddenDashboardCards.Order());
        Assert.Empty(d.PinnedDashboardCards);
        Assert.Empty(d.DashboardCardOrder);
        Assert.Equal([DashboardRing.Calories, DashboardRing.Training, DashboardRing.Sleep], d.DashboardRings);
        Assert.Equal(DashboardTodayStyle.Rings, d.DashboardTodayStyle);
    }

    [Fact]
    public void Apply_replaces_hidden_and_pinned_cards_and_keeps_pins_once()
    {
        var next = UserPreferences.Default.Apply(new PreferenceChanges
        {
            HiddenDashboardCards = [],
            PinnedDashboardCards = [DashboardCard.Sleep, DashboardCard.UpNext, DashboardCard.Sleep],
        });

        Assert.Empty(next.HiddenDashboardCards);
        Assert.Equal([DashboardCard.Sleep, DashboardCard.UpNext], next.PinnedDashboardCards);
    }

    [Fact]
    public void Apply_replaces_the_card_order_with_every_card_once_and_leaves_it_alone_otherwise()
    {
        var next = UserPreferences.Default.Apply(new PreferenceChanges { DashboardCardOrder = [DashboardCard.Volume, DashboardCard.Workouts, DashboardCard.Volume] });

        Assert.Equal([DashboardCard.Volume, DashboardCard.Workouts], next.DashboardCardOrder);
        Assert.Equal(next.DashboardCardOrder, next.Apply(new PreferenceChanges { PinnedDashboardCards = [DashboardCard.Sleep] }).DashboardCardOrder);
        Assert.ThrowsAny<ArgumentException>(() => next.Apply(new PreferenceChanges { DashboardCardOrder = [(DashboardCard)999] }));
    }

    [Theory]
    [InlineData(new DashboardRing[0])]
    [InlineData(new[] { DashboardRing.Calories, DashboardRing.Calories })]
    [InlineData(new[] { (DashboardRing)42 })]
    public void The_today_card_has_at_least_one_ring_and_no_repeats(DashboardRing[] rings) =>
        Assert.ThrowsAny<ArgumentException>(() => UserPreferences.Default.Apply(new PreferenceChanges { DashboardRings = rings }));

    [Fact]
    public void The_today_card_takes_every_ring() =>
        Assert.Equal(5, UserPreferences.Default.Apply(new PreferenceChanges
        { DashboardRings = [DashboardRing.Calories, DashboardRing.Training, DashboardRing.Sleep, DashboardRing.Steps, DashboardRing.Protein] }).DashboardRings.Count);

    [Fact]
    public void Apply_rejects_undefined_enum_values()
    {
        Assert.ThrowsAny<ArgumentException>(() =>
            UserPreferences.Default.Apply(new PreferenceChanges { SessionRpePrompt = (PromptFrequency)42 }));
        Assert.ThrowsAny<ArgumentException>(() =>
            UserPreferences.Default.Apply(new PreferenceChanges { MutedInsightTopics = [(InsightTopic)42] }));
        Assert.ThrowsAny<ArgumentException>(() =>
            UserPreferences.Default.Apply(new PreferenceChanges { RecoverySpeed = (RecoverySpeed)42 }));
    }

    [Fact]
    public void User_starts_with_the_defaults_and_raises_an_event_only_on_a_real_change()
    {
        var user = User.Create("a@example.com", "alice", "hash", "Alice", "Smith", 70m, 175, 3, new DateOnly(1990, 1, 1));
        Assert.Equal(UserPreferences.Default, user.Preferences);
        user.ClearDomainEvents();

        user.UpdatePreferences(new PreferenceChanges { CardioModule = true });
        Assert.Empty(user.DomainEvents);

        user.UpdatePreferences(new PreferenceChanges { CardioModule = false });
        Assert.False(user.Preferences.CardioModule);
        Assert.Single(user.DomainEvents.OfType<UserUpdated>());
    }

    // Guardrail (#98): a new setting needs a default (a non-nullable property on UserPreferences) and a way to change
    // it (a same-named property on PreferenceChanges that Apply honours). The frontend side is registry.test.ts.
    public static TheoryData<string> Settings()
    {
        var data = new TheoryData<string>();
        foreach (var p in typeof(PreferenceChanges).GetProperties()) data.Add(p.Name);
        return data;
    }

    [Fact]
    public void Every_setting_has_a_default_and_can_be_changed()
    {
        var settings = typeof(UserPreferences).GetProperties(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly).Select(p => p.Name);
        var changes = typeof(PreferenceChanges).GetProperties().Select(p => p.Name);
        Assert.Equal(settings.Order(), changes.Order());
    }

    [Theory]
    [MemberData(nameof(Settings))]
    public void Apply_honours_each_setting(string name)
    {
        var current = typeof(UserPreferences).GetProperty(name)!;
        var before = current.GetValue(UserPreferences.Default);
        Assert.NotNull(before);

        object other = before switch
        {
            bool b => !b,
            PromptFrequency f => f == PromptFrequency.Never ? PromptFrequency.Always : PromptFrequency.Never,
            int meals when name == nameof(UserPreferences.MealsPerDay) => meals + 4,
            int water when name == nameof(UserPreferences.WaterGoalMl) => water + 500,
            int hour => name == nameof(UserPreferences.FoodTimelineFrom) ? hour + 1 : hour - 1,
            IReadOnlyList<string> => new List<string> { "en:france" },
            IReadOnlySet<InsightTopic> => new List<InsightTopic> { InsightTopic.Sleep },
            IReadOnlySet<DashboardCard> or IReadOnlyList<DashboardCard> => new List<DashboardCard> { DashboardCard.Steps },
            IReadOnlyList<DashboardRing> => new List<DashboardRing> { DashboardRing.Protein },
            DashboardTodayStyle => DashboardTodayStyle.Bars,
            RecoverySpeed => RecoverySpeed.Faster,
            LoadStyle => LoadStyle.SameRir,
            WarmUpSets => WarmUpSets.Off,
            IReadOnlyDictionary<Guid, double> => new Dictionary<Guid, double> { [Guid.Empty] = 2 },
            _ => throw new InvalidOperationException($"Add a case for {name} ({before.GetType().Name}) to this test."),
        };
        var change = new PreferenceChanges();
        typeof(PreferenceChanges).GetProperty(name)!.SetValue(change, other);

        var after = current.GetValue(UserPreferences.Default.Apply(change));

        if (after is IReadOnlySet<InsightTopic> topics) Assert.Equal([InsightTopic.Sleep], topics);
        else if (after is IEnumerable<DashboardCard> cards) Assert.Equal([DashboardCard.Steps], cards);
        else if (after is IEnumerable<DashboardRing> rings) Assert.Equal([DashboardRing.Protein], rings);
        else Assert.Equal(other, after);
    }
}

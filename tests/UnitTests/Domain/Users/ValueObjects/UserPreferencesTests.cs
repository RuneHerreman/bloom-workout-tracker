using Bloom.Domain.Users;
using Bloom.Domain.Users.DomainEvents;
using Bloom.Domain.Users.ValueObjects;

namespace UnitTests.Domain.Users.ValueObjects;

public sealed class UserPreferencesTests
{
    [Fact]
    public void Default_turns_everything_on_except_recap_emails_check_in_and_adjusted_suggestions()
    {
        var d = UserPreferences.Default;

        Assert.True(d.CardioModule && d.HealthDataModule && d.NutritionModule && d.TrainingScienceModule
                    && d.GoalsModule && d.ProgressPhotosModule && d.LeaderboardModule);
        Assert.True(d.Insights && d.Predictions && d.PrCelebrations && d.ReadinessCard && d.LastSessionPlaceholders);
        Assert.Empty(d.MutedInsightTopics);
        Assert.True(d.QuickLog && d.VoiceLogging);
        Assert.True(d.GoalReachedNotification && d.ConnectionProblemNotification);
        Assert.Equal(PromptFrequency.Always, d.SessionRpePrompt);
        Assert.False(d.HideSensitiveNumbers);

        // The opt-in ones.
        Assert.False(d.WeeklyRecapEmail);
        Assert.False(d.MonthlyRecapEmail);
        Assert.False(d.YearInReviewEmail);
        Assert.Equal(PromptFrequency.Never, d.ReadinessCheckIn);
        Assert.False(d.AdjustedWeightSuggestions);
    }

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
    public void Apply_replaces_the_muted_topics()
    {
        var muted = UserPreferences.Default.Apply(new PreferenceChanges { MutedInsightTopics = [InsightTopic.Sleep, InsightTopic.Sleep, InsightTopic.Hrv] });
        var cleared = muted.Apply(new PreferenceChanges { MutedInsightTopics = [] });

        Assert.Equal([InsightTopic.Sleep, InsightTopic.Hrv], muted.MutedInsightTopics.Order());
        Assert.Empty(cleared.MutedInsightTopics);
    }

    [Fact]
    public void Apply_rejects_undefined_enum_values()
    {
        Assert.ThrowsAny<ArgumentException>(() =>
            UserPreferences.Default.Apply(new PreferenceChanges { SessionRpePrompt = (PromptFrequency)42 }));
        Assert.ThrowsAny<ArgumentException>(() =>
            UserPreferences.Default.Apply(new PreferenceChanges { MutedInsightTopics = [(InsightTopic)42] }));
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
}

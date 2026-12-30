using Bloom.Domain.ActivitySources;
using Bloom.Domain.ActivitySources.ValueObjects;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.ActivitySources;

public sealed class EverydayRulesTests
{
    private readonly ActivitySourceConnection _connection =
        ActivitySourceConnection.Create(EntityId.New<UserId>(), "strava", "42", "a", "r", DateTime.UtcNow.AddHours(1), "Athlete");

    [Theory]
    [InlineData("skating", 20)]
    [InlineData(null, 20)]
    [InlineData(" ", 20)]
    [InlineData("cycling", 0)]
    [InlineData("cycling", 601)]
    public void A_rule_needs_a_known_category_and_sensible_minutes(string? category, int minutes) =>
        Assert.ThrowsAny<ArgumentException>(() => EverydayRule.Create(category, minutes));

    [Fact]
    public void There_are_no_rules_by_default_and_at_most_one_per_category()
    {
        Assert.Empty(_connection.EverydayRules);
        Assert.Throws<ArgumentException>(() => _connection.SetEverydayRules([EverydayRule.Create("cycling", 20), EverydayRule.Create(" Cycling ", 30)]));
        _connection.SetEverydayRules([EverydayRule.Create("walking", 60), EverydayRule.Create("cycling", 20)]);
        Assert.Equal(["cycling", "walking"], _connection.EverydayRules.Select(r => r.Category));
    }

    [Fact]
    public void Yes_adds_the_rule_and_no_is_remembered()
    {
        _connection.AnswerEverydaySuggestion(EverydayRule.Create("cycling", 20), accept: true);
        _connection.AnswerEverydaySuggestion(EverydayRule.Create("walking", 30), accept: false);

        Assert.Equal([EverydayRule.Create("cycling", 20)], _connection.EverydayRules);
        Assert.False(_connection.CanSuggestEveryday("cycling"));
        Assert.False(_connection.CanSuggestEveryday("walking"));
        Assert.True(_connection.CanSuggestEveryday("running"));
    }

    [Fact]
    public void Clearing_the_rules_does_not_bring_the_suggestion_back()
    {
        _connection.SetEverydayRules([EverydayRule.Create("cycling", 20)]);
        _connection.SetEverydayRules([]);

        Assert.Empty(_connection.EverydayRules);
        Assert.False(_connection.CanSuggestEveryday("cycling"));
    }

    [Fact]
    public void A_missing_category_in_the_inbox_rules_is_refused_too() =>
        Assert.Throws<ArgumentException>(() => _connection.SetInboxRules(InboxMode.Auto, 0, [null!]));

    private static InboxActivity Ride(int seconds, string category = "cycling") =>
        InboxActivity.Create(EntityId.New<UserId>(), "strava", "1", "Ride", "Road Cycling", category, DateTime.UtcNow, seconds, seconds, 3000, null, null);

    [Theory]
    [InlineData(59, null)] // nothing to log: not even a minute
    [InlineData(60, WorkoutKind.Everyday)]
    [InlineData(20 * 60, WorkoutKind.Everyday)]
    [InlineData(20 * 60 + 59, WorkoutKind.Everyday)] // 20:59 shows as 20 minutes and counts as 20
    [InlineData(21 * 60, null)]
    public void A_rule_looks_at_whole_minutes(int seconds, WorkoutKind? expected)
    {
        _connection.SetInboxRules(InboxMode.Inbox, 0, []);
        _connection.SetEverydayRules([EverydayRule.Create("cycling", 20)]);
        Assert.Equal(expected, _connection.LogsAs(Ride(seconds), everydayOn: true, overlaps: false));
    }

    [Theory]
    // mode, everyday module, reviews overlaps, overlaps → becomes, and whether the overlap has to be looked up
    [InlineData(InboxMode.Auto, true, false, false, WorkoutKind.Everyday, true)] // before the Auto rules
    [InlineData(InboxMode.Auto, true, false, true, null, true)] // never over a log, even when Auto wouldn't mind
    [InlineData(InboxMode.Auto, false, false, true, WorkoutKind.Workout, false)] // module off: only the Auto rules
    [InlineData(InboxMode.Auto, false, true, true, null, true)]
    [InlineData(InboxMode.Auto, false, true, false, WorkoutKind.Workout, true)]
    [InlineData(InboxMode.Inbox, true, true, false, WorkoutKind.Everyday, true)]
    [InlineData(InboxMode.Inbox, false, true, false, null, false)]
    [InlineData(InboxMode.Off, true, true, false, null, false)]
    public void The_connection_decides_what_a_new_activity_becomes(InboxMode mode, bool everydayOn, bool reviews, bool overlaps, WorkoutKind? expected, bool matters)
    {
        _connection.SetInboxRules(mode, 0, []);
        _connection.ReviewOverlaps(reviews);
        _connection.SetEverydayRules([EverydayRule.Create("cycling", 20)]);

        Assert.Equal(expected, _connection.LogsAs(Ride(600), everydayOn, overlaps));
        Assert.Equal(matters, _connection.OverlapMatters(Ride(600), everydayOn));
    }

    [Theory]
    [InlineData(new[] { 12, 16 }, null)]
    [InlineData(new[] { 12, 16, 9 }, 20)]
    [InlineData(new[] { 12, 15, 9 }, 15)]
    [InlineData(new[] { 0, 0, 0 }, 5)]
    [InlineData(new[] { 12, 700, 9 }, ActivitySourceConnection.MaxInboxMinutes)]
    public void From_three_on_the_longest_rounded_up_is_suggested(int[] minutes, int? expected)
    {
        Assert.Equal(expected, _connection.SuggestEveryday("cycling", minutes)?.MaxMinutes);
        _connection.AnswerEverydaySuggestion(EverydayRule.Create("cycling", 20), accept: false);
        Assert.Null(_connection.SuggestEveryday("cycling", minutes));
    }

    [Fact]
    public void A_yes_replaces_the_rule_there_is()
    {
        _connection.SetEverydayRules([EverydayRule.Create("cycling", 20), EverydayRule.Create("walking", 45)]);
        _connection.AnswerEverydaySuggestion(EverydayRule.Create("cycling", 35), accept: true);
        Assert.Equal([EverydayRule.Create("cycling", 35), EverydayRule.Create("walking", 45)], _connection.EverydayRules);
    }
}

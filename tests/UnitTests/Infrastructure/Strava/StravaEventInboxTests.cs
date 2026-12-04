using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Strava;

namespace UnitTests.Infrastructure.Strava;

public sealed class StravaEventInboxTests
{
    private static readonly TimeSpan Window = TimeSpan.FromMilliseconds(150);

    private static StravaEventInbox NewInbox() => new(Window, new TestLogger<StravaEventInbox>(), TimeProvider.System);

    private static StravaWebhookEvent Event(string aspect, long objectId = 1, string type = "activity") =>
        new(type, objectId, aspect, 42, 777, null);

    private static CancellationToken ShortTimeout() => new CancellationTokenSource(TimeSpan.FromMilliseconds(600)).Token;

    [Fact]
    public async Task A_burst_of_events_for_the_same_activity_comes_out_once_with_the_last_aspect()
    {
        var inbox = NewInbox();
        inbox.Enqueue(Event("create"));
        inbox.Enqueue(Event("update"));
        inbox.Enqueue(Event("update"));

        var first = await inbox.Dequeue(CancellationToken.None);

        Assert.Equal("update", first.AspectType);
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => inbox.Dequeue(ShortTimeout()));
    }

    [Theory]
    [InlineData("create", "delete", "update")]
    [InlineData("delete", "update", "create")]
    public async Task A_delete_wins_over_other_events_in_the_same_burst(params string[] aspects)
    {
        var inbox = NewInbox();
        foreach (var aspect in aspects) inbox.Enqueue(Event(aspect));

        var only = await inbox.Dequeue(CancellationToken.None);

        Assert.Equal("delete", only.AspectType);
    }

    [Fact]
    public async Task Events_for_different_activities_are_not_merged()
    {
        var inbox = NewInbox();
        inbox.Enqueue(Event("create", objectId: 1));
        inbox.Enqueue(Event("create", objectId: 2));

        var a = await inbox.Dequeue(CancellationToken.None);
        var b = await inbox.Dequeue(CancellationToken.None);

        Assert.Equal([1L, 2L], new[] { a.ObjectId, b.ObjectId }.Order());
    }

    [Fact]
    public async Task An_event_is_held_back_for_the_collapse_window()
    {
        var inbox = NewInbox();
        var started = DateTime.UtcNow;
        inbox.Enqueue(Event("create"));

        await inbox.Dequeue(CancellationToken.None);

        Assert.True(DateTime.UtcNow - started >= Window - TimeSpan.FromMilliseconds(20));
    }

    [Fact]
    public async Task An_event_after_processing_starts_a_new_round()
    {
        var inbox = NewInbox();
        inbox.Enqueue(Event("create"));
        await inbox.Dequeue(CancellationToken.None);

        inbox.Enqueue(Event("update"));
        var second = await inbox.Dequeue(CancellationToken.None);

        Assert.Equal("update", second.AspectType);
    }
}

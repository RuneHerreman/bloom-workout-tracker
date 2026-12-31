using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Strava;
using Microsoft.Extensions.DependencyInjection;
using UnitTests.Application.ActivitySources;
using UnitTests.Application.Mocks;

namespace UnitTests.Infrastructure.Strava;

/// <summary>Inbox + processor + the real use cases, with Strava (as an activity source) and persistence faked.</summary>
public sealed class StravaEventPipelineTests : ActivitySourceTestBase
{
    private const long SubscriptionId = 777;
    private const long Athlete = 42;
    private const long Activity9001 = 9001;

    private readonly FakeActivitySource _strava = new(StravaActivitySource.SourceName);

    private async Task ConnectStrava()
    {
        var connection = Bloom.Domain.ActivitySources.ActivitySourceConnection.Create(
            User.Id, StravaActivitySource.SourceName, Athlete.ToString(), "access", "refresh", DateTime.UtcNow.AddHours(1), "Athlete");
        // Log everything, so an event shows up as a workout.
        connection.SetInboxRules(Bloom.Domain.ActivitySources.InboxMode.Auto, 0, []);
        connection.ReviewOverlaps(false);
        await ActivitySourceConnectionRepository.Save(connection);
    }

    private ServiceProvider Services()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton<IUnitOfWork>(UnitOfWork);
        services.AddSingleton<IActivitySource>(_strava);
        services.AddSingleton(ExerciseRepository as Bloom.Domain.Exercises.IExerciseRepository);
        services.AddSingleton(Routes);
        services.AddScoped<ActivityWorkoutMapper>();
        services.AddScoped<ActivityImporter>();
        services.AddScoped<IUseCase<HandleActivityEventInput, HandleActivityEventOutput>, HandleActivityEvent>();
        services.AddScoped<IUseCase<HandleActivitySourceDeauthorizationInput, HandleActivitySourceDeauthorizationOutput>, HandleActivitySourceDeauthorization>();
        return services.BuildServiceProvider();
    }

    private static StravaWebhookState Subscribed()
    {
        var state = new StravaWebhookState();
        state.Set(SubscriptionId);
        return state;
    }

    private async Task<Bloom.Domain.LoggedWorkouts.LoggedWorkout?> StravaWorkout()
    {
        var found = await LoggedWorkoutRepository.ByExternalId(User.Id, "strava:9001");
        return found.HasValue ? found.Value : null;
    }

    [Fact]
    public async Task Three_events_for_the_same_activity_within_seconds_fetch_the_activity_once()
    {
        await ConnectStrava();
        _strava.Has(Activity(id: "9001"));
        await using var provider = Services();

        var inbox = new StravaEventInbox(TimeSpan.FromMilliseconds(100), new TestLogger<StravaEventInbox>(), TimeProvider.System);
        using var processor = new StravaEventProcessor(inbox, Subscribed(), provider.GetRequiredService<IServiceScopeFactory>(), new TestLogger<StravaEventProcessor>());
        await processor.StartAsync(CancellationToken.None);

        foreach (var aspect in new[] { "create", "update", "update" })
            inbox.Enqueue(new StravaWebhookEvent("activity", Activity9001, aspect, Athlete, SubscriptionId, null));

        await WaitUntil(async () => await StravaWorkout() is not null);
        await Task.Delay(300); // a stray second fetch would show up by now
        await processor.StopAsync(CancellationToken.None);

        Assert.Equal(1, _strava.FetchCount("9001"));
    }

    [Theory]
    [InlineData(SubscriptionId + 1, true)]
    [InlineData(SubscriptionId, false)]
    public async Task Events_from_another_subscription_or_while_none_is_registered_are_ignored(long subscriptionId, bool registered)
    {
        await ConnectStrava();
        _strava.Has(Activity(id: "9001"));
        await using var provider = Services();
        var processor = new StravaEventProcessor(new StravaEventInbox(TimeSpan.Zero, new TestLogger<StravaEventInbox>(), TimeProvider.System),
            registered ? Subscribed() : new StravaWebhookState(), provider.GetRequiredService<IServiceScopeFactory>(), new TestLogger<StravaEventProcessor>());

        await processor.Process(new StravaWebhookEvent("activity", Activity9001, "create", Athlete, subscriptionId, null), CancellationToken.None);

        Assert.Null(await StravaWorkout());
        Assert.Empty(_strava.Fetches);
    }

    [Fact]
    public async Task A_deauthorisation_event_removes_the_connection()
    {
        await ConnectStrava();
        _strava.Revoked = true;
        await using var provider = Services();
        var processor = new StravaEventProcessor(new StravaEventInbox(TimeSpan.Zero, new TestLogger<StravaEventInbox>(), TimeProvider.System),
            Subscribed(), provider.GetRequiredService<IServiceScopeFactory>(), new TestLogger<StravaEventProcessor>());

        await processor.Process(new StravaWebhookEvent("athlete", Athlete, "update", Athlete, SubscriptionId, Authorized: false), CancellationToken.None);

        Assert.False((await ActivitySourceConnectionRepository.ByExternalAccount(StravaActivitySource.SourceName, Athlete.ToString())).HasValue);
    }

    private static async Task WaitUntil(Func<Task<bool>> condition)
    {
        var deadline = DateTime.UtcNow.AddSeconds(10);
        while (!await condition())
        {
            Assert.True(DateTime.UtcNow < deadline, "Timed out waiting for the event to be processed");
            await Task.Delay(25);
        }
    }
}

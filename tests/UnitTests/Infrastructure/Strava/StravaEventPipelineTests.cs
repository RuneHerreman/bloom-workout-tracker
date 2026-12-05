using Bloom.Application.Contracts.Ports;
using Bloom.Application.Strava;
using Bloom.Domain.Shared;
using Bloom.Domain.Strava;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Strava;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Infrastructure.Strava;

/// <summary>Inbox + processor + real use cases, with Strava and persistence faked.</summary>
public sealed class StravaEventPipelineTests : ApplicationTestBase
{
    private const long SubscriptionId = 777;
    private const long AthleteId = 42;
    private const long ActivityId = 9001;

    [Fact]
    public async Task Three_events_for_the_same_activity_within_seconds_fetch_the_activity_once()
    {
        var userId = EntityId.New<UserId>();
        await StravaConnectionRepository.Save(StravaConnection.Create(userId, AthleteId, "access", "refresh", DateTime.UtcNow.AddHours(1), "Athlete"));
        var strava = new FakeStravaClient();
        strava.Has(new StravaActivityResult(ActivityId, "Run", "Run", DateTime.UtcNow, 1000, 900, 3000f));

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton<IUnitOfWork>(UnitOfWork);
        services.AddSingleton<IStravaClient>(strava);
        services.AddSingleton<IStravaActivityMapper, FakeStravaActivityMapper>();
        services.AddSingleton<IStravaWebhookState>(new FakeStravaWebhookState(SubscriptionId));
        services.AddSingleton(Routes);
        services.AddScoped<StravaImportService>();
        services.AddScoped<IUseCase<HandleStravaActivityEventInput, HandleStravaActivityEventOutput>, HandleStravaActivityEvent>();
        services.AddScoped<IUseCase<HandleStravaDeauthorizationInput, HandleStravaDeauthorizationOutput>, HandleStravaDeauthorization>();
        await using var provider = services.BuildServiceProvider();

        var inbox = new StravaEventInbox(TimeSpan.FromMilliseconds(100), new TestLogger<StravaEventInbox>(), TimeProvider.System);
        using var processor = new StravaEventProcessor(inbox, provider.GetRequiredService<IServiceScopeFactory>(), new TestLogger<StravaEventProcessor>());
        await processor.StartAsync(CancellationToken.None);

        foreach (var aspect in new[] { "create", "update", "update" })
            inbox.Enqueue(new StravaWebhookEvent("activity", ActivityId, aspect, AthleteId, SubscriptionId, null));

        await WaitUntil(async () => (await LoggedWorkoutRepository.ByExternalId(userId, StravaActivityMapper.ExternalId(ActivityId))).HasValue);
        await Task.Delay(300); // a stray second fetch would show up by now
        await processor.StopAsync(CancellationToken.None);

        Assert.Equal(1, strava.FetchCount(ActivityId));
    }

    [Fact]
    public async Task A_deauthorisation_event_runs_through_the_processor_and_removes_the_connection()
    {
        await StravaConnectionRepository.Save(StravaConnection.Create(EntityId.New<UserId>(), AthleteId, "access", "refresh", DateTime.UtcNow.AddHours(1), "Athlete"));

        var services = new ServiceCollection();
        services.AddLogging();
        services.AddSingleton<IUnitOfWork>(UnitOfWork);
        services.AddSingleton<IStravaWebhookState>(new FakeStravaWebhookState(SubscriptionId));
        services.AddScoped<IUseCase<HandleStravaDeauthorizationInput, HandleStravaDeauthorizationOutput>, HandleStravaDeauthorization>();
        await using var provider = services.BuildServiceProvider();
        var inbox = new StravaEventInbox(TimeSpan.Zero, new TestLogger<StravaEventInbox>(), TimeProvider.System);
        using var processor = new StravaEventProcessor(inbox, provider.GetRequiredService<IServiceScopeFactory>(), new TestLogger<StravaEventProcessor>());

        await processor.Process(new StravaWebhookEvent("athlete", AthleteId, "update", AthleteId, SubscriptionId, Authorized: false), CancellationToken.None);

        Assert.False((await StravaConnectionRepository.ByStravaAthleteId(AthleteId)).HasValue);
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

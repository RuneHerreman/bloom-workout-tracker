using System.Runtime.CompilerServices;
using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace IntegrationTests;

/// <summary>One person's sync that can't be saved (#368) leaves the others' alone.</summary>
[Collection(PostgresCollection.Name)]
public class AutoSyncIsolationTests(PostgresFixture db)
{
    /// <summary>Gives the account in <see cref="Broken"/> an activity the database refuses: its name is too long.</summary>
    private sealed class Source : IActivitySource
    {
        public string Name { get; } = $"test-{Guid.NewGuid():N}"[..20];
        public string DisplayName => Name;
        public bool PushesActivities => false;
        public string? Broken { get; set; }

        public async IAsyncEnumerable<IReadOnlyList<SourceActivity>> Activities(string accessToken, DateTime? since, [EnumeratorCancellation] CancellationToken ct = default)
        {
            await Task.Yield();
            yield return [new SourceActivity("1", accessToken == Broken ? new string('x', 500) : "Run", "Outdoor Run", DateTime.UtcNow.AddHours(-2), 1800, 1800, 5000)];
        }

        public string? CategoryOf(string exercise) => null;
        public string BuildAuthUrl(string state) => "";
        public Task<SourceAccount> ExchangeCode(string code, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<SourceTokens?> TryRefreshToken(string refreshToken, CancellationToken ct = default) => throw new NotSupportedException();
        public Task<SourceActivity?> GetActivity(string accessToken, string activityId, CancellationToken ct = default) => Task.FromResult<SourceActivity?>(null);
        public Task<IReadOnlyList<ActivityTrackPoint>> GetTrack(string accessToken, SourceActivity activity, CancellationToken ct = default) => Task.FromResult<IReadOnlyList<ActivityTrackPoint>>([]);
    }

    [SkippableFact]
    public async Task The_next_person_still_syncs()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        var source = new Source();
        await using (var seed = factory.Services.CreateAsyncScope())
        {
            var uow = seed.ServiceProvider.GetRequiredService<IUnitOfWork>();
            for (var i = 0; i < 2; i++)
            {
                var user = User.Register($"sync-{Guid.NewGuid():N}@example.com", "hash");
                await uow.Repo<IUserRepository>().Save(user);
                await uow.Repo<IActivitySourceConnectionRepository>().Save(
                    ActivitySourceConnection.Create(user.Id, source.Name, $"account-{i}", $"token-{i}", "refresh", DateTime.UtcNow.AddHours(6), "Athlete"));
            }
            await uow.Do();
        }

        IReadOnlyList<ActivitySourceConnection> connections;
        await using (var look = factory.Services.CreateAsyncScope())
            connections = await look.ServiceProvider.GetRequiredService<IUnitOfWork>().Repo<IActivitySourceConnectionRepository>().BySource(source.Name);
        source.Broken = connections[0].AccessToken;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var sp = scope.ServiceProvider;
            await new AutoSyncActivities(sp.GetRequiredService<IUnitOfWork>(), [source], sp.GetRequiredService<ActivityImporter>(),
                sp.GetRequiredService<ReconnectEmails>(), NullLogger<AutoSyncActivities>.Instance).SyncAll(default);
        }

        await using var after = factory.Services.CreateAsyncScope();
        var inbox = after.ServiceProvider.GetRequiredService<IUnitOfWork>().Repo<IInboxActivityRepository>();
        Assert.Empty(await inbox.BySource(connections[0].UserId, source.Name));
        Assert.Single(await inbox.BySource(connections[1].UserId, source.Name));
    }
}

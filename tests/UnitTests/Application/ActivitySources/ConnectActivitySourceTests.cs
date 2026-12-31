using Bloom.Application.ActivitySources;
using Bloom.Domain.ActivitySources;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;

namespace UnitTests.Application.ActivitySources;

public sealed class ConnectActivitySourceTests : ActivitySourceTestBase
{
    private Task<ConnectActivitySourceOutput> ConnectWithCode() =>
        new ConnectActivitySource(UnitOfWork, StubCurrentUser.With(User.Id), Sources).Execute(new ConnectActivitySourceInput(Source.Name, "code"));

    private async Task<ActivitySourceConnection> Stored() =>
        (await ActivitySourceConnectionRepository.ByUserId(User.Id, Source.Name)).Value;

    [Fact]
    public async Task A_first_connection_asks_before_logging_anything()
    {
        await ConnectWithCode();

        var connection = await Stored();
        Assert.Equal(InboxMode.Inbox, connection.InboxMode);
        Assert.True(connection.InboxReviewOverlaps);
        Assert.Empty(connection.InboxCategoryList);
    }

    [Fact]
    public async Task Reconnecting_keeps_the_rules_the_person_chose()
    {
        await ConnectWithCode();
        (await Stored()).SetInboxRules(InboxMode.Auto, 30, ["running"]);
        await UnitOfWork.Do();

        await ConnectWithCode();

        Assert.Equal(InboxMode.Auto, (await Stored()).InboxMode);
    }

    [Fact]
    public async Task Reconnecting_with_another_account_follows_that_one_from_the_start()
    {
        await ConnectWithCode();
        (await Stored()).MarkSynced(DateTime.UtcNow, DateTime.UtcNow);

        await ConnectWithCode();
        Assert.NotNull((await Stored()).SyncedThrough); // the same account: carries on

        Source.Account = Source.Account with { ExternalAccountId = "77", Name = "Other athlete" };
        await ConnectWithCode();

        var connection = await Stored();
        Assert.Equal(("77", "Other athlete"), (connection.ExternalAccountId, connection.AccountName));
        Assert.Null(connection.LastSyncedAt);
        Assert.Null(connection.SyncedThrough);
        Assert.True((await ActivitySourceConnectionRepository.ByExternalAccount(Source.Name, "77")).HasValue);
    }

    [Fact]
    public async Task Without_permission_to_read_activities_nothing_is_connected()
    {
        Source.MissingPermissions = true;

        Assert.True((await ConnectWithCode()).MissingPermissions);
        Assert.False((await ActivitySourceConnectionRepository.ByUserId(User.Id, Source.Name)).HasValue);
    }

    [Fact]
    public async Task A_source_without_refresh_tokens_can_be_connected()
    {
        Source.RefreshToken = "";
        await ConnectWithCode();

        var connection = await Stored();
        connection.ValidateState();
        Assert.False(connection.IsExpired());
    }

    [Fact]
    public async Task Sync_now_asks_again_right_after_a_sync()
    {
        await Connect();
        var sync = new SyncActivities(UnitOfWork, StubCurrentUser.With(User.Id), Sources, Importer(), CreateLogger<SyncActivities>());

        await sync.Execute(new SyncActivitiesInput(Source.Name));
        await sync.Execute(new SyncActivitiesInput(Source.Name));
        Assert.Single(Source.ListedSince);

        await sync.Execute(new SyncActivitiesInput(Source.Name, Now: true));
        Assert.Equal(2, Source.ListedSince.Count);
    }

    private Task ConnectWithKey(string key) =>
        new ConnectActivitySourceWithKey(UnitOfWork, StubCurrentUser.With(User.Id), Sources).Execute(new ConnectActivitySourceWithKeyInput(Source.Name, key));

    [Fact]
    public async Task An_api_key_connects_and_asks_before_logging_like_any_other_connection()
    {
        await ConnectWithKey($" {FakeActivitySource.ApiKey} ");

        Assert.Equal((FakeActivitySource.ApiKey, InboxMode.Inbox), ((await Stored()).AccessToken, (await Stored()).InboxMode));
    }

    [Fact]
    public async Task A_refused_api_key_leaves_the_connection_as_it_was()
    {
        await Assert.ThrowsAsync<ActivitySourceKeyRefusedException>(() => ConnectWithKey("wrong"));
        Assert.False((await ActivitySourceConnectionRepository.ByUserId(User.Id, Source.Name)).HasValue);

        await ConnectWithCode();
        await Assert.ThrowsAsync<ActivitySourceKeyRefusedException>(() => ConnectWithKey("wrong"));
        Assert.Equal("access", (await Stored()).AccessToken);
    }
}

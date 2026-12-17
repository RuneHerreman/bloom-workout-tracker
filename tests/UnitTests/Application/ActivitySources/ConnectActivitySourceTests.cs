using Bloom.Application.ActivitySources;
using Bloom.Domain.ActivitySources;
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
}

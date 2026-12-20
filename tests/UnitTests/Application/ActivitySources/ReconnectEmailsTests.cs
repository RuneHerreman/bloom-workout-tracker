using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;

namespace UnitTests.Application.ActivitySources;

/// <summary>One email when a connected app refuses Bloom's access (#274).</summary>
public sealed class ReconnectEmailsTests : ActivitySourceTestBase
{
    private sealed class Links : IAppLinks
    {
        public bool IsConfigured => true;
        public string? ConnectedApps() => "https://bloom.example.test/profile/apps";
        public string? YearInReview(int year) => null;
        public string? PasswordReset(string secret) => null;
        public string? Food() => null;
        public string? WeeklyReview() => null;
        public string? Unsubscribe(string token) => null;
    }

    private readonly FakeEmailSender _sender = new();

    private Task Sync(IEmailSender? sender = null) =>
        new AutoSyncActivities(UnitOfWork, Sources, Importer(),
            new ReconnectEmails(UnitOfWork, sender ?? _sender, new Links(), CreateLogger<ReconnectEmails>()),
            CreateLogger<AutoSyncActivities>()).SyncAll(CancellationToken.None);

    /// <summary>A connection whose expired token the source (which refuses every refresh) won't renew.</summary>
    private async Task<ActivitySourceConnection> Broken(bool settingOn = true)
    {
        User.UpdatePreferences(new PreferenceChanges { ConnectionProblemNotification = settingOn });
        var connection = await Connect();
        connection.UpdateTokens("access", null, DateTime.UtcNow.AddMinutes(-1));
        return connection;
    }

    [Fact]
    public async Task One_email_names_the_source_and_links_to_reconnect()
    {
        await Broken();

        await Sync();
        await Sync();

        var mail = Assert.Single(_sender.Sent);
        Assert.Equal($"Reconnect {Source.Name} to Bloom", mail.Subject);
        Assert.Contains("https://bloom.example.test/profile/apps", mail.TextBody, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_new_email_goes_out_only_after_it_worked_again()
    {
        var connection = await Broken();
        await Sync();

        connection.UpdateTokens("access", null, DateTime.UtcNow.AddHours(1)); // reconnected
        await Sync();
        Assert.Null(connection.ReconnectEmailSentAt);

        connection.MarkSynced(DateTime.UtcNow.AddDays(-1), null); // due again
        connection.UpdateTokens("access", null, DateTime.UtcNow.AddMinutes(-1));
        await Sync();

        Assert.Equal(2, _sender.Sent.Count);
    }

    [Theory]
    [InlineData("nl", "Koppel")]
    [InlineData("fr", "Reconnectez")]
    [InlineData("de", "erneut")]
    public async Task The_email_is_in_the_apps_language(string language, string word)
    {
        User.SetLanguage(language);
        await Broken();

        await Sync();

        Assert.Contains(word, Assert.Single(_sender.Sent).Subject, StringComparison.Ordinal);
    }

    [Fact]
    public async Task With_the_setting_off_nothing_is_sent_or_marked()
    {
        var connection = await Broken(settingOn: false);

        await Sync();

        Assert.Empty(_sender.Sent);
        Assert.Null(connection.ReconnectEmailSentAt);
    }

    [Fact]
    public async Task Without_email_configured_it_is_left_for_later()
    {
        var connection = await Broken();

        await Sync(new FakeEmailSender(configured: false));

        Assert.Null(connection.ReconnectEmailSentAt);
    }
}

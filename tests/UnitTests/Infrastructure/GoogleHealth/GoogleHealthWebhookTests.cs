using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.GoogleHealth;
using Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;
using Microsoft.Extensions.Logging.Abstractions;

namespace UnitTests.Infrastructure.GoogleHealth;

public sealed class GoogleHealthWebhookTests
{
    private static readonly DateOnly Today = new(2026, 3, 10);

    [Fact]
    public void A_notification_payload_becomes_what_to_refetch()
    {
        using var doc = JsonDocument.Parse("""
            [
              {"data":{"version":"1","clientProvidedSubscriptionName":"s","healthUserId":"hu-1","operation":"UPSERT","dataType":"sleep",
                "intervals":[{"physicalTimeInterval":{"startTime":"2026-03-07T22:15:00Z","endTime":"2026-03-08T05:45:00Z"},
                              "civilIso8601TimeInterval":{"startTime":"2026-03-07T23:15:00","endTime":"2026-03-08T06:45:00"}}]}},
              {"data":{"healthUserId":"hu-1","operation":"DELETE","dataType":"sleep","recordId":"4815162342","intervals":[]}},
              {"data":{"operation":"UPSERT","dataType":"steps"}},
              {"nothing":"here"}
            ]
            """);

        var notifications = GoogleHealthWebhookController.Parse(doc.RootElement, Today).ToList();

        Assert.Equal(2, notifications.Count);
        Assert.Equal(new HealthChange("google-health", "hu-1", HealthData.Sleep, false, null, new(2026, 3, 7), new(2026, 3, 8), "sleep"), notifications[0]);
        Assert.Equal(new HealthChange("google-health", "hu-1", HealthData.Sleep, true, "4815162342", Today, Today, "sleep"), notifications[1]);
    }

    [Theory]
    [InlineData("Bearer 0123456789abcdef", true)]
    [InlineData("Bearer 0123456789abcdeX", false)]
    [InlineData("", false)]
    public void Only_our_secret_is_accepted(string header, bool expected) =>
        Assert.Equal(expected, GoogleHealthWebhookController.Authorized(header, "Bearer 0123456789abcdef"));

    [Fact]
    public void An_unset_secret_accepts_nothing() =>
        Assert.False(GoogleHealthWebhookController.Authorized("Bearer ", "Bearer "));

    [Fact]
    public async Task Waiting_notifications_for_the_same_person_and_type_are_merged()
    {
        var inbox = new GoogleHealthNotificationInbox(NullLogger<GoogleHealthNotificationInbox>.Instance);
        inbox.Enqueue(new HealthChange("google-health", "hu", HealthData.Steps, false, null, new(2026, 3, 8), new(2026, 3, 8), "steps"));
        inbox.Enqueue(new HealthChange("google-health", "hu", HealthData.Steps, false, null, new(2026, 3, 5), new(2026, 3, 6), "steps"));
        inbox.Enqueue(new HealthChange("google-health", "hu", HealthData.Sleep, false, null, new(2026, 3, 8), new(2026, 3, 8), "sleep"));

        var first = await inbox.Dequeue(CancellationToken.None);
        var second = await inbox.Dequeue(CancellationToken.None);

        Assert.Equal(("steps", new DateOnly(2026, 3, 5), new DateOnly(2026, 3, 8)), (first.DataType, first.From, first.To));
        Assert.Equal("sleep", second.DataType);
    }

    [Theory]
    [InlineData("2026-03-10T02:00:00Z", 4, 2)]
    [InlineData("2026-03-10T04:00:00Z", 4, 24)]
    [InlineData("2026-03-10T05:30:00Z", 4, 22.5)]
    public void The_daily_sync_waits_for_its_hour(string now, int hour, double hours) =>
        Assert.Equal(TimeSpan.FromHours(hours), GoogleHealthDailySync.UntilNextRun(DateTimeOffset.Parse(now, System.Globalization.CultureInfo.InvariantCulture), hour));
}

using Bloom.Application.Contracts.Ports;
using Bloom.Application.Reviews;
using Bloom.Domain.Reviews;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Reviews;

/// <summary>The weekly and monthly recaps (#83): opted-in users only, at 07:00 their time, once per period.</summary>
public sealed class SendRecapEmailsTests : ApplicationTestBase
{
    private sealed class ManualTime(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class Links : IAppLinks
    {
        public bool IsConfigured => true;
        public string? ConnectedApps() => null;
        public string? YearInReview(int year) => null;
        public string? PasswordReset(string secret) => null;
        public string? Food() => null;
        public string? WeeklyReview() => "https://bloom.example.test/review/week";
        public string? Unsubscribe(string token) => $"https://bloom.example.test/unsubscribe#{token}";
    }

    private sealed class PlainTokens : IUnsubscribeTokens
    {
        public string Create(UnsubscribeRequest request) => $"{request.UserId:N}|{request.Email}";

        public UnsubscribeRequest? Read(string token)
        {
            var parts = token.Split('|');
            return parts.Length == 2 ? new UnsubscribeRequest(Guid.Parse(parts[0]), parts[1]) : null;
        }
    }

    // Monday 4 January 2027, 06:30 UTC: 07:30 in Brussels.
    private static readonly DateTimeOffset Monday = new(2027, 1, 4, 6, 30, 0, TimeSpan.Zero);
    private readonly ManualTime _time = new(Monday);
    private readonly FakeEmailSender _sender = new();
    private readonly FakeTrainingHistoryQuery _history = new([], [], 0);

    private async Task<User> AddUser(PreferenceChanges changes, string? timeZone = "Europe/Brussels")
    {
        var user = User.Create("anna@example.test", "anna", "hash", "Anna", "Tester", 80m, 180, 3, new DateOnly(1990, 1, 1));
        user.UpdatePreferences(changes);
        user.SetTimeZone(timeZone);
        await UserRepository.Save(user);
        return user;
    }

    private Task Run() =>
        new SendRecapEmails(UnitOfWork, _history, _sender, new Links(), new PlainTokens(), _time, CreateLogger<SendRecapEmails>())
            .Run(CancellationToken.None);

    [Fact]
    public async Task On_monday_morning_last_weeks_recap_goes_out_once()
    {
        await AddUser(new PreferenceChanges { WeeklyRecapEmail = true });

        await Run();
        _time.Now = Monday.AddMinutes(15);
        await Run();

        var mail = Assert.Single(_sender.Sent);
        Assert.Equal("Your week: 28 Dec to 3 Jan", mail.Subject);
        Assert.Contains("Workouts: 0", mail.TextBody, StringComparison.Ordinal);
        Assert.Contains("/unsubscribe#", mail.HtmlBody, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Nothing_goes_out_before_seven_in_the_users_time_zone()
    {
        await AddUser(new PreferenceChanges { WeeklyRecapEmail = true }, timeZone: null); // 06:30 UTC

        await Run();

        Assert.Empty(_sender.Sent);
    }

    [Fact]
    public async Task On_the_first_the_monthly_recap_goes_out()
    {
        await AddUser(new PreferenceChanges { MonthlyRecapEmail = true });
        _time.Now = new DateTimeOffset(2027, 2, 1, 8, 0, 0, TimeSpan.Zero);

        await Run();

        Assert.Equal("Your month: January 2027", Assert.Single(_sender.Sent).Subject);
    }

    [Fact]
    public async Task Nothing_goes_out_with_recaps_off()
    {
        await AddUser(new PreferenceChanges());

        await Run();

        Assert.Empty(_sender.Sent);
    }

    [Fact]
    public async Task The_unsubscribe_link_switches_both_recaps_off()
    {
        var user = await AddUser(new PreferenceChanges { WeeklyRecapEmail = true, MonthlyRecapEmail = true });
        var token = new PlainTokens().Create(new UnsubscribeRequest(user.Id.Value, user.Email.Value));

        await new UnsubscribeFromRecapEmails(new PlainTokens(), UnitOfWork).Execute(new UnsubscribeFromRecapEmailsInput(token));
        await Run();

        Assert.Empty(_sender.Sent);
    }

    [Fact]
    public async Task A_link_sent_to_an_old_address_does_nothing()
    {
        var user = await AddUser(new PreferenceChanges { WeeklyRecapEmail = true });
        var token = new PlainTokens().Create(new UnsubscribeRequest(user.Id.Value, "old@example.test"));

        await Assert.ThrowsAsync<BloomGeneralException>(() =>
            new UnsubscribeFromRecapEmails(new PlainTokens(), UnitOfWork).Execute(new UnsubscribeFromRecapEmailsInput(token)));
    }
}

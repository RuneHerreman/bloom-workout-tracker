using Bloom.Application.Contracts.Ports;
using Bloom.Application.Reviews;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Reviews;

/// <summary>The New Year's email (#84): opted-in users only, one mail per user and year, also across restarts.</summary>
public sealed class SendYearInReviewEmailsTests : ApplicationTestBase
{
    private sealed class ManualTime(DateTimeOffset now) : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = now;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class FixedLinks(string? baseUrl) : IAppLinks
    {
        public bool IsConfigured => baseUrl is not null;
        public string? ConnectedApps() => null;
        public string? YearInReview(int year) => baseUrl is null ? null : $"{baseUrl}/year/{year}";
        public string? PasswordReset(string secret) => null;
        public string? WeeklyReview() => null;
        public string? Unsubscribe(string token) => null;
        public string? Food() => baseUrl is null ? null : $"{baseUrl}/food";
    }

    private sealed class FlakySender : IEmailSender
    {
        public bool IsConfigured => true;
        public HashSet<string> Failing { get; } = [];
        public List<EmailMessage> Sent { get; } = [];

        public Task<bool> Send(EmailMessage message, CancellationToken ct = default)
        {
            if (Failing.Contains(message.To)) throw new Bloom.Shared.Exceptions.EmailDeliveryException("smtp down");
            Sent.Add(message);
            return Task.FromResult(true);
        }
    }

    private static readonly DateTimeOffset NewYear = new(2027, 1, 1, 0, 0, 5, TimeSpan.Zero);
    private readonly ManualTime _time = new(NewYear);

    private async Task<User> AddUser(string name, bool optedIn)
    {
        var user = User.Create($"{name}@example.test", name, "hash", name, "Tester", 80m, 180, 3, new DateOnly(1990, 1, 1));
        if (optedIn) user.UpdatePreferences(new PreferenceChanges { YearInReviewEmail = true });
        await UserRepository.Save(user);
        return user;
    }

    private SendYearInReviewEmails Job(IEmailSender sender, string? baseUrl = "https://bloom.example.test") =>
        new(UnitOfWork, sender, new FixedLinks(baseUrl), _time, CreateLogger<SendYearInReviewEmails>());

    [Fact]
    public async Task On_new_year_each_opted_in_user_gets_one_email_with_a_link_to_last_years_review()
    {
        await AddUser("anna", optedIn: true);
        await AddUser("bob", optedIn: false);
        var sender = new FakeEmailSender();

        await Job(sender).Run(CancellationToken.None);

        var mail = Assert.Single(sender.Sent);
        Assert.Equal("anna@example.test", mail.To);
        Assert.Contains("https://bloom.example.test/year/2026", mail.HtmlBody, StringComparison.Ordinal);
        Assert.Contains("https://bloom.example.test/year/2026", mail.TextBody, StringComparison.Ordinal);
        Assert.Contains("2026", mail.Subject, StringComparison.Ordinal);
        Assert.Equal(2026, Assert.Single(YearInReviewDeliveryRepository.All).Year);
    }

    [Fact]
    public async Task Running_again_never_sends_a_second_email_for_the_same_year()
    {
        await AddUser("anna", optedIn: true);
        var sender = new FakeEmailSender();
        var job = Job(sender);

        await job.Run(CancellationToken.None);
        _time.Now = NewYear.AddHours(1);
        await job.Run(CancellationToken.None);
        _time.Now = new DateTimeOffset(2027, 1, 20, 9, 0, 0, TimeSpan.Zero);
        await job.Run(CancellationToken.None);

        Assert.Single(sender.Sent);
    }

    [Fact]
    public async Task A_restart_after_midnight_catches_up_and_a_restart_after_sending_does_not_repeat()
    {
        await AddUser("anna", optedIn: true);
        var sender = new FakeEmailSender();

        // The app was down at midnight and comes back on 3 January: the host schedules from "now", the job still delivers.
        _time.Now = new DateTimeOffset(2027, 1, 3, 10, 30, 0, TimeSpan.Zero);
        var restarted = Job(sender);
        Assert.Equal(new DateTimeOffset(2027, 1, 3, 11, 0, 0, TimeSpan.Zero), restarted.NextRunAfter(_time.Now));
        await restarted.Run(CancellationToken.None);
        Assert.Single(sender.Sent);

        // A brand new job instance (another process start) has no memory but the database.
        _time.Now = _time.Now.AddHours(5);
        await Job(sender).Run(CancellationToken.None);
        Assert.Single(sender.Sent);
    }

    [Fact]
    public async Task A_user_who_opts_in_later_in_january_still_gets_the_email_once()
    {
        await AddUser("anna", optedIn: true);
        var bob = await AddUser("bob", optedIn: false);
        var sender = new FakeEmailSender();
        var job = Job(sender);
        await job.Run(CancellationToken.None);

        bob.UpdatePreferences(new PreferenceChanges { YearInReviewEmail = true });
        await UserRepository.Save(bob);
        _time.Now = NewYear.AddDays(9);
        await job.Run(CancellationToken.None);
        await job.Run(CancellationToken.None);

        Assert.Equal(["anna@example.test", "bob@example.test"], sender.Sent.Select(m => m.To).Order());
        Assert.Equal(2, YearInReviewDeliveryRepository.All.Count);
    }

    [Fact]
    public async Task Each_new_year_is_delivered_again()
    {
        await AddUser("anna", optedIn: true);
        var sender = new FakeEmailSender();
        var job = Job(sender);
        await job.Run(CancellationToken.None);

        _time.Now = new DateTimeOffset(2028, 1, 1, 0, 0, 5, TimeSpan.Zero);
        await job.Run(CancellationToken.None);

        Assert.Equal(2, sender.Sent.Count);
        Assert.Contains("/year/2027", sender.Sent[1].TextBody, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Outside_january_nothing_is_sent()
    {
        await AddUser("anna", optedIn: true);
        var sender = new FakeEmailSender();
        _time.Now = new DateTimeOffset(2027, 2, 1, 0, 0, 0, TimeSpan.Zero);

        await Job(sender).Run(CancellationToken.None);

        Assert.Empty(sender.Sent);
        Assert.Empty(YearInReviewDeliveryRepository.All);
    }

    [Fact]
    public async Task Without_email_or_a_base_url_nothing_is_sent_and_nothing_is_marked_so_it_goes_out_once_configured()
    {
        await AddUser("anna", optedIn: true);

        await Job(new FakeEmailSender(configured: false)).Run(CancellationToken.None);
        var working = new FakeEmailSender();
        await Job(working, baseUrl: null).Run(CancellationToken.None);
        Assert.Empty(working.Sent);
        Assert.Empty(YearInReviewDeliveryRepository.All);

        _time.Now = NewYear.AddDays(2);
        await Job(working).Run(CancellationToken.None);
        Assert.Single(working.Sent);
    }

    [Fact]
    public async Task A_send_that_is_skipped_by_the_sender_is_not_marked_as_sent()
    {
        await AddUser("anna", optedIn: true);
        // Configured per IsConfigured, but the sender reports "skipped" (false).
        var sender = new SkippingSender();

        await Job(sender).Run(CancellationToken.None);

        Assert.Empty(YearInReviewDeliveryRepository.All);
    }

    [Fact]
    public async Task A_failing_mail_does_not_block_the_others_and_is_retried_at_the_next_run()
    {
        await AddUser("anna", optedIn: true);
        await AddUser("bob", optedIn: true);
        var sender = new FlakySender();
        sender.Failing.Add("anna@example.test");
        var job = Job(sender);

        await job.Run(CancellationToken.None);
        Assert.Equal(["bob@example.test"], sender.Sent.Select(m => m.To));

        sender.Failing.Clear();
        _time.Now = NewYear.AddHours(1);
        await job.Run(CancellationToken.None);
        Assert.Equal(["bob@example.test", "anna@example.test"], sender.Sent.Select(m => m.To));
    }

    [Fact]
    public void The_job_runs_hourly_during_january_and_otherwise_waits_for_the_next_new_year()
    {
        var job = Job(new FakeEmailSender());

        Assert.Equal(new DateTimeOffset(2027, 1, 1, 1, 0, 0, TimeSpan.Zero), job.NextRunAfter(NewYear));
        Assert.Equal(new DateTimeOffset(2027, 1, 31, 23, 0, 0, TimeSpan.Zero), job.NextRunAfter(new DateTimeOffset(2027, 1, 31, 22, 59, 0, TimeSpan.Zero)));
        Assert.Equal(new DateTimeOffset(2028, 1, 1, 0, 0, 0, TimeSpan.Zero), job.NextRunAfter(new DateTimeOffset(2027, 1, 31, 23, 30, 0, TimeSpan.Zero)));
        Assert.Equal(new DateTimeOffset(2028, 1, 1, 0, 0, 0, TimeSpan.Zero), job.NextRunAfter(new DateTimeOffset(2027, 6, 15, 8, 0, 0, TimeSpan.Zero)));
        Assert.Equal(new DateTimeOffset(2027, 1, 1, 0, 0, 0, TimeSpan.Zero), job.NextRunAfter(new DateTimeOffset(2026, 12, 31, 23, 59, 59, TimeSpan.Zero)));
    }

    private sealed class SkippingSender : IEmailSender
    {
        public bool IsConfigured => true;
        public Task<bool> Send(EmailMessage message, CancellationToken ct = default) => Task.FromResult(false);
    }
}

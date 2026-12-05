using System.Globalization;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Emailing;
using Bloom.Domain.Reviews;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Reviews;

/// <summary>
/// Mails everybody who opted in (Notifications, Year in review email) a link to last year's review. Delivered once per
/// user and year, also across restarts: the scheduler only remembers due times in memory, so this job
/// <list type="bullet">
/// <item>runs every hour during January (UTC), not just at midnight on the 1st, so a restart or an outage over New Year's
/// is caught up within the hour;</item>
/// <item>remembers each delivery in the database (<see cref="YearInReviewDelivery"/>, unique per user and year) right
/// after the mail left, and skips users already marked;</item>
/// <item>marks nothing when the mail was skipped (no SMTP or no <see cref="IAppLinks"/> base URL) or failed, so the
/// next run tries again.</item>
/// </list>
/// If saving the mark fails right after a successful send, the user gets the mail again on the next run: the
/// trade-off is "at least once" rather than losing someone's review.
/// </summary>
public sealed class SendYearInReviewEmails(
    IUnitOfWork uow,
    IEmailSender sender,
    IAppLinks links,
    TimeProvider time,
    ILogger<SendYearInReviewEmails> logger
) : IScheduledJob
{
    public const string JobName = "year-in-review-email";

    private static readonly EmailTemplate Template = new(
        "Your {{year}} in review is ready",
        "<p>Hi {{name}},</p><p>Your {{year}} on Bloom is ready: what you lifted, ran and kept up, all in one place.</p>"
        + "<p><a href=\"{{link}}\">Open your {{year}} in review</a></p>"
        + "<p>You get this email because you switched on <em>Year in review email</em> in your Bloom settings.</p>",
        "Hi {{name}},\n\nYour {{year}} on Bloom is ready: what you lifted, ran and kept up, all in one place.\n\n"
        + "{{link}}\n\nYou get this email because you switched on \"Year in review email\" in your Bloom settings.\n");

    public string Name => JobName;

    /// <summary>The next top of the hour while it is still January; otherwise 1 January of the coming year.</summary>
    public DateTimeOffset? NextRunAfter(DateTimeOffset after)
    {
        var utc = after.ToUniversalTime();
        if (utc.Month == 1)
        {
            var nextHour = new DateTimeOffset(utc.Year, utc.Month, utc.Day, utc.Hour, 0, 0, TimeSpan.Zero).AddHours(1);
            if (nextHour.Month == 1) return nextHour;
        }

        return new DateTimeOffset(utc.Year + 1, 1, 1, 0, 0, 0, TimeSpan.Zero);
    }

    public async Task Run(CancellationToken ct)
    {
        var now = time.GetUtcNow();
        if (now.Month != 1) return;
        var year = now.Year - 1;

        if (!sender.IsConfigured)
        {
            logger.LogInformation("Year in review emails for {Year} wait: email isn't configured", year);
            return;
        }

        var link = links.YearInReview(year);
        if (link is null)
        {
            logger.LogWarning("Year in review emails for {Year} wait: set App:BaseUrl so the email can link to the page", year);
            return;
        }

        var optedIn = await uow.Repo<IUserRepository>().OptedInToYearInReviewEmail(ct);
        if (optedIn.Count == 0) return;

        var alreadySent = await uow.Repo<IYearInReviewDeliveryRepository>().SentTo(year, ct);
        foreach (var user in optedIn.Where(u => !alreadySent.Contains(u.Id)))
        {
            ct.ThrowIfCancellationRequested();

            var name = string.IsNullOrWhiteSpace(user.FirstName) ? user.Username.Value : user.FirstName;
            var message = Template.Render(user.Email.Value, new Dictionary<string, string>
            {
                ["name"] = name,
                ["year"] = year.ToString(CultureInfo.InvariantCulture),
                ["link"] = link,
            }, name);

            bool sent;
            try
            {
                sent = await sender.Send(message, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Year in review email for {Year} to user {UserId} failed; trying again at the next run", year, user.Id.Value);
                continue;
            }

            if (!sent) continue;

            await uow.Save<IYearInReviewDeliveryRepository>(YearInReviewDelivery.Create(user.Id, year, now.UtcDateTime));
            await uow.Do(ct);
        }
    }
}

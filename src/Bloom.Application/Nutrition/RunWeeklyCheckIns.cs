using Bloom.Application.Contracts.Ports;
using Bloom.Application.Emailing;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <summary>
/// Creates the weekly check-ins (#111): for everyone with a goal, on or after their check-in weekday (UTC), one
/// check-in per week that suggests new targets.
/// <list type="bullet">
/// <item>Runs every hour, so a restart or an outage on the day is caught up later that week.</item>
/// <item>Idempotent: a user with a check-in for the week (pending, accepted or skipped) is left alone.</item>
/// <item>Honours the settings: Nutrition or Weekly check-in off = no work for that user; goals and old check-ins stay.</item>
/// <item>With Check-in email on, mails "Your weekly check-in is ready" after the check-in is saved. Email not
/// configured (or no public address to link to) only logs a warning: the check-in is there either way.</item>
/// </list>
/// </summary>
public sealed class RunWeeklyCheckIns(
    IUnitOfWork uow,
    IEmailSender sender,
    IAppLinks links,
    TimeProvider time,
    ILogger<RunWeeklyCheckIns> logger
) : IScheduledJob
{
    public const string JobName = "weekly-check-in";
    public static readonly TimeSpan Interval = TimeSpan.FromHours(1);

    private static readonly EmailTemplate Template = new(
        "Your weekly check-in is ready",
        "<p>Hi {{name}},</p><p>Your weekly nutrition check-in is ready: Bloom suggests {{kcal}} kcal a day for your goal.</p>"
        + "<p><a href=\"{{link}}\">Accept, edit or skip it</a></p>"
        + "<p>You get this email because you switched on <em>Check-in email</em> in your Bloom settings.</p>",
        "Hi {{name}},\n\nYour weekly nutrition check-in is ready: Bloom suggests {{kcal}} kcal a day for your goal.\n\n"
        + "Accept, edit or skip it: {{link}}\n\nYou get this email because you switched on \"Check-in email\" in your Bloom settings.\n");

    public string Name => JobName;

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct)
    {
        var created = await Process(time.GetUtcNow().UtcDateTime, ct);
        if (created > 0) logger.LogInformation("Created {Count} weekly check-ins", created);
    }

    /// <summary>Creates the check-ins due at <paramref name="now"/>; returns how many.</summary>
    public async Task<int> Process(DateTime now, CancellationToken ct)
    {
        var users = (await uow.Repo<IUserRepository>().WithWeeklyCheckInOn(ct)).ToDictionary(u => u.Id);
        if (users.Count == 0) return 0;

        var today = DateOnly.FromDateTime(now);
        var weekStart = CheckIn.WeekOf(today);
        var goals = await uow.Repo<INutritionGoalRepository>().ForUsers(users.Keys.ToList(), ct);
        var done = await uow.Repo<ICheckInRepository>().UsersWithCheckIn(users.Keys.ToList(), weekStart, ct);

        var count = 0;
        foreach (var goal in goals.Where(g => DayIndex(today.DayOfWeek) >= DayIndex(g.CheckInDay) && !done.Contains(g.UserId)))
        {
            ct.ThrowIfCancellationRequested();
            var user = users[goal.UserId];
            var (checkIn, isNew) = await CheckIns.Prepare(uow, user, goal, today, now, refresh: false, ct);
            await uow.Do(ct);
            if (!isNew) continue;
            count++;
            if (user.Preferences.CheckInEmail) await Mail(user, checkIn, ct);
        }
        return count;
    }

    private async Task Mail(User user, CheckIn checkIn, CancellationToken ct)
    {
        if (!sender.IsConfigured)
        {
            logger.LogWarning("Check-in email to user {UserId} skipped: email isn't configured", user.Id.Value);
            return;
        }
        var link = links.Food();
        if (link is null)
        {
            logger.LogWarning("Check-in email to user {UserId} skipped: set App:BaseUrl so the email can link to Bloom", user.Id.Value);
            return;
        }

        var name = string.IsNullOrWhiteSpace(user.FirstName) ? user.Username.Value : user.FirstName;
        var message = Template.Render(user.Email.Value, new Dictionary<string, string>
        {
            ["name"] = name,
            ["kcal"] = checkIn.Kcal.ToString("N0", System.Globalization.CultureInfo.InvariantCulture),
            ["link"] = link,
        }, name);
        try
        {
            await sender.Send(message, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Check-in email to user {UserId} failed", user.Id.Value);
        }
    }

    /// <summary>Monday = 0 … Sunday = 6.</summary>
    private static int DayIndex(DayOfWeek day) => ((int)day + 6) % 7;
}

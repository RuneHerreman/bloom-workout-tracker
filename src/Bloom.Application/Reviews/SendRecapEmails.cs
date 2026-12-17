using System.Globalization;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Emailing;
using Bloom.Domain.Reviews;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Reviews;

/// <summary>
/// Mails the recaps people opted in to: last week's on Monday from 07:00 in their time zone, last month's on the 1st.
/// The day after still counts, so an outage doesn't lose a recap. Each one is marked in the database
/// (<see cref="RecapDelivery"/>) right after it left, so restarts never send it twice.
/// </summary>
public sealed class SendRecapEmails(
    IUnitOfWork uow,
    ITrainingHistoryQuery trainingQuery,
    IEmailSender sender,
    IAppLinks links,
    IUnsubscribeTokens unsubscribeTokens,
    TimeProvider time,
    ILogger<SendRecapEmails> logger
) : IScheduledJob
{
    public const string JobName = "recap-email";

    private const int SendFromHour = 7;
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);
    private static readonly CultureInfo English = CultureInfo.GetCultureInfo("en-GB");

    public string Name => JobName;

    /// <summary>The next quarter hour, so every time zone's 07:00 is met.</summary>
    public DateTimeOffset? NextRunAfter(DateTimeOffset after)
    {
        var utc = after.ToUniversalTime();
        return new DateTimeOffset(utc.Ticks - utc.Ticks % Interval.Ticks, TimeSpan.Zero) + Interval;
    }

    public async Task Run(CancellationToken ct)
    {
        if (!sender.IsConfigured) return;
        if (!links.IsConfigured)
        {
            logger.LogWarning("Recap emails wait: set App:BaseUrl so they can link to Bloom");
            return;
        }

        var now = time.GetUtcNow();
        var sent = new Dictionary<(RecapKind, DateOnly), IReadOnlySet<UserId>>();
        foreach (var user in await uow.Repo<IUserRepository>().OptedInToRecapEmail(ct))
        {
            var local = TimeZoneInfo.ConvertTime(now, ZoneOf(user));
            foreach (var (kind, from, to) in Due(user, local.DateTime))
            {
                ct.ThrowIfCancellationRequested();

                if (!sent.TryGetValue((kind, from), out var done))
                    sent[(kind, from)] = done = await uow.Repo<IRecapDeliveryRepository>().SentTo(kind, from, ct);
                if (done.Contains(user.Id)) continue;

                try
                {
                    if (!await sender.Send(await Compose(user, kind, from, to, ct), ct)) continue;
                }
                catch (Exception ex) when (ex is not OperationCanceledException)
                {
                    // One person's broken data or mailbox must not hold up everybody else's recap.
                    logger.LogError(ex, "{Kind} recap for user {UserId} failed; trying again at the next run", kind, user.Id.Value);
                    continue;
                }

                await uow.Save<IRecapDeliveryRepository>(RecapDelivery.Create(user.Id, kind, from, now.UtcDateTime));
                await uow.Do(ct);
            }
        }
    }

    private static TimeZoneInfo ZoneOf(User user) =>
        user.TimeZone is { } id && TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone) ? zone : TimeZoneInfo.Utc;

    private static IEnumerable<(RecapKind Kind, DateOnly From, DateOnly To)> Due(User user, DateTime local)
    {
        var today = DateOnly.FromDateTime(local);
        bool InWindow(bool firstDay, bool secondDay) => secondDay || (firstDay && local.Hour >= SendFromHour);

        if (user.Preferences.WeeklyRecapEmail
            && InWindow(today.DayOfWeek == DayOfWeek.Monday, today.DayOfWeek == DayOfWeek.Tuesday))
        {
            var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7));
            yield return (RecapKind.Weekly, monday.AddDays(-7), monday.AddDays(-1));
        }

        if (user.Preferences.MonthlyRecapEmail && InWindow(today.Day == 1, today.Day == 2))
        {
            var first = new DateOnly(today.Year, today.Month, 1);
            yield return (RecapKind.Monthly, first.AddMonths(-1), first.AddDays(-1));
        }
    }

    private async Task<EmailMessage> Compose(User user, RecapKind kind, DateOnly from, DateOnly to, CancellationToken ct)
    {
        var summary = await GetPeriodSummary.Summarize(trainingQuery, uow, user.Id, new GetPeriodSummaryInput(from, to), ct);
        // A month is compared with the calendar month before it, not with the same number of days.
        var previous = kind == RecapKind.Weekly
            ? summary.Previous
            : (await GetPeriodSummary.Summarize(
                trainingQuery, uow, user.Id, new GetPeriodSummaryInput(from.AddMonths(-1), from.AddDays(-1)), ct)).Current;

        var rows = Rows(user.Preferences, summary, previous);
        var period = kind == RecapKind.Weekly
            ? $"{from.ToString("d MMM", English)} to {to.ToString("d MMM", English)}"
            : from.ToString("MMMM yyyy", English);
        var comparedWith = kind == RecapKind.Weekly ? "the week before" : "the month before";

        var token = unsubscribeTokens.Create(new UnsubscribeRequest(user.Id.Value, user.Email.Value));
        var name = string.IsNullOrWhiteSpace(user.FirstName) ? user.Username.Value : user.FirstName;
        var values = new Dictionary<string, string>
        {
            ["name"] = name,
            ["period"] = period,
            ["comparedWith"] = comparedWith,
            ["unsubscribe"] = links.Unsubscribe(token)!,
            ["link"] = links.WeeklyReview()!,
        };

        var htmlRows = new System.Text.StringBuilder();
        var textRows = new System.Text.StringBuilder();
        for (var i = 0; i < rows.Count; i++)
        {
            values[$"label{i}"] = rows[i].Label;
            values[$"value{i}"] = rows[i].Value;
            values[$"before{i}"] = rows[i].Before;
            htmlRows.Append(CultureInfo.InvariantCulture, $"<tr><th align=\"left\">{{{{label{i}}}}}</th><td>{{{{value{i}}}}}</td><td>{{{{before{i}}}}}</td></tr>");
            textRows.Append(CultureInfo.InvariantCulture, $"{{{{label{i}}}}}: {{{{value{i}}}}} ({{{{before{i}}}}})\n");
        }

        // No colours are set, so light and dark mail clients both use their own.
        var reviewLink = kind == RecapKind.Weekly;
        var template = new EmailTemplate(
            kind == RecapKind.Weekly ? "Your week: {{period}}" : "Your month: {{period}}",
            "<meta name=\"color-scheme\" content=\"light dark\">"
            + "<p>Hi {{name}},</p><p>This is {{period}} on Bloom, next to {{comparedWith}}.</p>"
            + $"<table cellpadding=\"6\"><tr><td></td><td><strong>Now</strong></td><td><strong>Before</strong></td></tr>{htmlRows}</table>"
            + (reviewLink ? "<p><a href=\"{{link}}\">Open your weekly review</a></p>" : "")
            + "<p><a href=\"{{unsubscribe}}\">Stop recap emails</a></p>",
            "Hi {{name}},\n\nThis is {{period}} on Bloom, with {{comparedWith}} between brackets.\n\n"
            + textRows
            + (reviewLink ? "\nYour weekly review: {{link}}\n" : "")
            + "\nStop recap emails: {{unsubscribe}}\n");

        return template.Render(user.Email.Value, values, name);
    }

    private static List<(string Label, string Value, string Before)> Rows(
        Domain.Users.ValueObjects.UserPreferences preferences, GetPeriodSummaryOutput summary, PeriodMetrics previous)
    {
        var current = summary.Current;
        var rows = new List<(string, string, string)>();
        void Add(string label, Func<PeriodMetrics, decimal?> pick, string unit = "", bool always = false)
        {
            var now = pick(current);
            var before = pick(previous);
            if (!always && now is null or 0 && before is null or 0) return;
            string Show(decimal? v) => v is null ? "-" : v.Value.ToString("#,0.#", English) + unit;
            rows.Add((label, Show(now), Show(before)));
        }

        Add("Workouts", m => m.Sessions, always: true);
        Add("Sets", m => m.Sets);
        Add("Volume", m => m.VolumeKg, " kg");
        if (preferences.CardioModule)
        {
            Add("Cardio distance", m => m.Cardio.DistanceKm, " km");
            Add("Cardio time", m => m.Cardio.DurationMinutes, " min");
        }
        if (preferences.HealthDataModule)
        {
            Add("Sleep per night", m => m.Health.AvgSleepMinutes / 60, " h");
            Add("Resting heart rate", m => m.Health.AvgRestingHr, " bpm");
            Add("Steps per day", m => m.Health.AvgSteps is { } steps ? Math.Round(steps) : null);
        }
        if (!preferences.HideSensitiveNumbers)
            Add("Body weight", m => m.Health.WeightKg, " kg");
        if (summary.Prs.Count > 0)
            rows.Add(("Personal records", summary.Prs.Count.ToString(English), "-"));

        return rows;
    }
}

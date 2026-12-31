using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <summary>
/// Works out and stores the daily expenditure estimates (#110) of users whose food or weight changed
/// (<see cref="ExpenditureHistory.IsStale"/>), who have food logged but no estimates yet, or whose estimates are from
/// before today (the nightly run).
/// <list type="bullet">
/// <item>Honours the settings: users with Nutrition or Expenditure estimate off are skipped (no background work); their
/// stored estimates are kept and caught up when they switch it back on.</item>
/// <item>Idempotent: the same food and weigh-ins give the same estimates.</item>
/// <item>Bounded: at most <see cref="MaxPerRun"/> users per run.</item>
/// </list>
/// </summary>
public sealed class RecalculateExpenditure(IUnitOfWork uow, ILogger<RecalculateExpenditure> logger) : IScheduledJob
{
    public const string JobName = "expenditure-recalculation";
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(1);
    public const int MaxPerRun = 50;

    public string Name => JobName;

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct)
    {
        var done = await Process(DateTime.UtcNow, MaxPerRun, ct);
        if (done > 0) logger.LogInformation("Recalculated the expenditure estimate of {Count} users", done);
    }

    /// <summary>Recalculates up to <paramref name="limit"/> users as of <paramref name="now"/>; returns how many.</summary>
    public async Task<int> Process(DateTime now, int limit, CancellationToken ct)
    {
        var users = (await uow.Repo<IUserRepository>().WithExpenditureEstimateOn(ct)).ToDictionary(u => u.Id);
        if (users.Count == 0) return 0;

        var today = DateOnly.FromDateTime(now);
        var histories = uow.Repo<IExpenditureHistoryRepository>();
        var due = await histories.NeedingCalculation(users.Keys.ToList(), today.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc), limit, ct);

        foreach (var userId in due)
        {
            ct.ThrowIfCancellationRequested();
            try
            {
                await Recalculate(histories, users[userId], today, now, ct);
            }
            catch
            {
                // Nothing was worked out, so it still has to be.
                uow.Discard();
                if (await histories.ForUser(userId, CancellationToken.None) is { } unfinished)
                {
                    unfinished.MarkStale();
                    await uow.Do(CancellationToken.None);
                }
                throw;
            }
        }
        return due.Count;
    }

    private async Task Recalculate(IExpenditureHistoryRepository histories, User user, DateOnly today, DateTime now, CancellationToken ct)
    {
        var history = await histories.ForUser(user.Id, ct) ?? ExpenditureHistory.Create(user.Id);
        // Before reading: food logged from here on marks it stale again, and the next run picks it up.
        history.StartCalculation();
        await histories.Save(history);
        await uow.Do(ct);

        var inputs = await ExpenditureSync.Load(uow, user, today, ct);
        history.Replace(
            inputs.Daily.Select(d => ExpenditureEstimate.Create(d.Date, (int)Math.Round(d.Kcal), d.Quality)),
            now);
        await histories.Save(history);
        await uow.Do(ct);
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;

namespace Bloom.Application.Users;

/// <summary>Gathers what automatic heart-rate zones are worked out from: activity peaks, age and typical resting heart rate.</summary>
public static class AutomaticZones
{
    /// <summary>Resting heart rate is the median of the daily readings over this many days.</summary>
    public const int RestingWindowDays = 60;

    public static async Task<AutomaticHeartRate> Figures(IUnitOfWork uow, User user, DateOnly today, CancellationToken ct)
    {
        var peaks = await uow.Repo<IActivityRouteRepository>().HeartRatePeaks(user.Id, ct);
        return AutomaticHeartRate.From(peaks, AgeOn(user.BirthDate, today), await TypicalRestingHr(uow, user.Id, today, ct));
    }

    public static async Task<int?> TypicalRestingHr(IUnitOfWork uow, UserId userId, DateOnly today, CancellationToken ct)
    {
        var readings = (await uow.Repo<IHeartMetricsRepository>().ForUser(userId, today.AddDays(-RestingWindowDays), today, ct))
            .Where(h => h.RestingHr is > 0)
            .Select(h => h.RestingHr!.Value)
            .Order()
            .ToList();
        return readings.Count == 0 ? null : readings[readings.Count / 2];
    }

    private static int AgeOn(DateOnly birth, DateOnly today)
    {
        var age = today.Year - birth.Year;
        return birth.AddYears(age) > today ? age - 1 : age;
    }
}

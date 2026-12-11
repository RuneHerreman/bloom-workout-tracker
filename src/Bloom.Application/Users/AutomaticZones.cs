using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;

namespace Bloom.Application.Users;

/// <summary>Gathers what automatic heart-rate zones are worked out from: activity peaks, age and typical resting heart rate.</summary>
public static class AutomaticZones
{
    /// <summary>Resting heart rate is the median of the daily readings over this many days.</summary>
    public const int RestingWindowDays = 60;

    /// <summary>
    /// The zones that apply to the user: the saved ones, or automatic ones worked out now while nothing is saved yet
    /// (automatic is the default, so nothing has to wait for <see cref="RefreshAutomaticZones"/>).
    /// </summary>
    public static async Task<HeartRateZones> InUse(IUnitOfWork uow, User user, DateOnly today, CancellationToken ct) =>
        user.HeartRateZones ?? (await Figures(uow, user, today, ct)).Zones();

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

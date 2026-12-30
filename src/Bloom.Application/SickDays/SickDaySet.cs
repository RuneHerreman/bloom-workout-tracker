using Bloom.Application.Contracts.Ports;
using Bloom.Domain.SickDays;
using Bloom.Domain.Users;

namespace Bloom.Application.SickDays;

/// <summary>
/// The days someone was sick, for whatever leaves them out (#395): baselines, insights and streaks. Without any, and with
/// the setting off, every number is what it would be without this feature.
/// </summary>
public sealed class SickDaySet(IReadOnlyList<SickPeriod> periods)
{
    public static readonly SickDaySet None = new([]);

    public bool Any => periods.Count > 0;
    public bool Contains(DateOnly date) => Touches(date, date);
    public bool Touches(DateOnly from, DateOnly to) => periods.Any(p => p.Touches(from, to));

    internal static async Task<SickDaySet> Of(IUnitOfWork uow, User user, CancellationToken ct) =>
        user.Preferences.SickDaysModule ? new SickDaySet(await uow.Repo<ISickPeriodRepository>().ForUser(user.Id, ct)) : None;
}

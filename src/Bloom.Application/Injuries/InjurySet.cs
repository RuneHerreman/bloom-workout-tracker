using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Injuries;
using Bloom.Domain.Users;

namespace Bloom.Application.Injuries;

/// <summary>
/// Which exercises were to be avoided when, for what learns from training (#396): a lift held back by an injury says nothing
/// about strength. Without injuries, and with the setting off, every number is what it would be without this feature.
/// </summary>
public sealed class InjurySet(IReadOnlyList<Injury> injuries)
{
    public static readonly InjurySet None = new([]);

    public bool Affects(Guid exerciseId, DateOnly day) => injuries.Any(i => i.Affects(exerciseId, day));

    internal static async Task<InjurySet> Of(IUnitOfWork uow, User user, CancellationToken ct) =>
        user.Preferences.SickDaysModule ? new InjurySet(await uow.Repo<IInjuryRepository>().ForUser(user.Id, ct)) : None;
}

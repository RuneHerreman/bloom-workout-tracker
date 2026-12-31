using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;

namespace Bloom.Application.LoggedWorkouts;

/// <summary>Days on the person's calendar as the UTC moments workouts are stored with, first and last included.</summary>
internal static class LocalPeriod
{
    public static async Task<(DateTime? From, DateTime? To)> InUtc(IUnitOfWork uow, UserId userId, DateOnly? from, DateOnly? to)
    {
        if (from is null && to is null) return (null, null);
        var user = await uow.Repo<IUserRepository>().ById(userId);
        var zone = user.HasValue ? LocalDays.ZoneOf(user.Value) : TimeZoneInfo.Utc;
        return (from is { } first ? LocalDays.StartUtc(first, zone) : null,
            // A microsecond is the finest Postgres stores.
            to is { } last ? LocalDays.StartUtc(last.AddDays(1), zone).AddMicroseconds(-1) : null);
    }
}

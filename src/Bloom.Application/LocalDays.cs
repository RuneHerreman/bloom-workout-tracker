using Bloom.Domain.Users;

namespace Bloom.Application;

/// <summary>
/// The person's own calendar day. Workouts are stored in UTC, but food, weigh-ins and everything the app shows use the
/// day on the person's clock (<see cref="User.TimeZone"/>); a user without a zone gets UTC days.
/// </summary>
public static class LocalDays
{
    public static TimeZoneInfo ZoneOf(User user) => Zone(user.TimeZone);

    public static TimeZoneInfo Zone(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return TimeZoneInfo.Utc;
        return TimeZoneInfo.TryFindSystemTimeZoneById(id, out var zone) ? zone : TimeZoneInfo.Utc;
    }

    /// <summary>A UTC moment on the clock of <paramref name="zone"/>, for the time of day.</summary>
    public static DateTime ToLocal(DateTime utc, TimeZoneInfo zone) =>
        TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), zone);

    /// <summary>The local day a UTC moment falls on.</summary>
    public static DateOnly Of(DateTime utc, TimeZoneInfo zone) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.SpecifyKind(utc, DateTimeKind.Utc), zone));

    /// <summary>The UTC moment the local day begins (a midnight the clocks skip counts from the first local minute after it).</summary>
    public static DateTime StartUtc(DateOnly date, TimeZoneInfo zone)
    {
        var local = date.ToDateTime(TimeOnly.MinValue, DateTimeKind.Unspecified);
        while (zone.IsInvalidTime(local)) local = local.AddMinutes(30);
        return TimeZoneInfo.ConvertTimeToUtc(local, zone);
    }
}

using System.Globalization;
using ModelContextProtocol;

namespace Bloom.Infrastructure.Mcp;

/// <summary>The arguments tools share, checked with an error the assistant can act on.</summary>
internal static class McpArguments
{
    public static DateOnly Date(string value) =>
        DateOnly.TryParseExact(value, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date)
            ? date
            : throw new McpException("Dates are yyyy-MM-dd.");

    /// <summary>A moment with the user's UTC offset; null when left out.</summary>
    public static DateTimeOffset? Moment(string? value) =>
        value is null ? null
        : DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsed) ? parsed
        : throw new McpException("'at' must be an ISO 8601 date and time.");

    public static DateOnly? OptionalDate(string? value) => value is null ? null : Date(value);

    /// <summary>A period ending today and <paramref name="defaultDays"/> long unless the caller says otherwise.</summary>
    public static (DateOnly From, DateOnly To) Range(string? from, string? to, int defaultDays, int maxDays)
    {
        var end = OptionalDate(to) ?? DateOnly.FromDateTime(DateTime.UtcNow);
        var start = OptionalDate(from) ?? end.AddDays(1 - defaultDays);
        if (start > end) throw new McpException("'from' must be on or before 'to'.");
        if (end.DayNumber - start.DayNumber >= maxDays) throw new McpException($"Ask for at most {maxDays} days at a time.");
        return (start, end);
    }

    public static int Limit(int value, int max) => Math.Clamp(value, 1, max);
}

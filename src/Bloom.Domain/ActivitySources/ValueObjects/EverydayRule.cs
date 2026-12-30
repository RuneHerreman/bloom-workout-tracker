using Bloom.Domain.Shared;

namespace Bloom.Domain.ActivitySources.ValueObjects;

/// <summary>Activities of this category up to this long are logged as everyday activity without asking.</summary>
public sealed record EverydayRule : ValueObject
{
    /// <summary>One of <see cref="ActivitySourceConnection.InboxCategories"/>.</summary>
    public string Category { get; }
    public int MaxMinutes { get; }

    private EverydayRule(string category, int maxMinutes)
    {
        Category = category;
        MaxMinutes = maxMinutes;
    }

    public static EverydayRule Create(string? category, int maxMinutes)
    {
        var known = ActivitySourceConnection.KnownCategory(category);
        if (maxMinutes is < 1 or > ActivitySourceConnection.MaxInboxMinutes)
            throw new ArgumentOutOfRangeException(nameof(maxMinutes), $"Minutes must be between 1 and {ActivitySourceConnection.MaxInboxMinutes}.");
        return new EverydayRule(known, maxMinutes);
    }

    /// <summary>In whole minutes, as the activity shows: 20:59 is 20 minutes. Under a minute there is nothing to log, so no rule takes it.</summary>
    public bool Matches(InboxActivity activity) => activity.Category == Category && activity.DurationMinutes >= 1 && activity.DurationMinutes <= MaxMinutes;
}

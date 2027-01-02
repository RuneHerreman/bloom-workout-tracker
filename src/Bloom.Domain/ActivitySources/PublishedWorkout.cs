using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.ActivitySources;

public readonly record struct PublishedWorkoutId(Guid Value) : IEntityId;

/// <summary>
/// A planned workout that is on the calendar of a connected app (#354), so a change updates it there and a skipped one is taken
/// off. One per (user, source, day the program planned it on).
/// </summary>
public class PublishedWorkout : AggregateRoot<PublishedWorkoutId>
{
    public UserId UserId { get; private set; }
    public string Source { get; private set; } = string.Empty;
    /// <summary>Whose calendar it is on: after connecting another account it says nothing about the new one's.</summary>
    public string ExternalAccountId { get; private set; } = string.Empty;
    /// <summary>The day the program put it on; stays the same when it's moved.</summary>
    public DateOnly PlannedOn { get; private set; }
    /// <summary>The day it's on in that calendar.</summary>
    public DateOnly Date { get; private set; }
    /// <summary>Its id there.</summary>
    public string ExternalId { get; private set; } = string.Empty;
    /// <summary>Says what was sent: the same fingerprint means there is nothing to update.</summary>
    public string Fingerprint { get; private set; } = string.Empty;

    private PublishedWorkout() { }

    private PublishedWorkout(PublishedWorkoutId id) : base(id) { }

    public static PublishedWorkout Create(UserId userId, string source, string externalAccountId, DateOnly plannedOn, DateOnly date, string externalId, string fingerprint)
    {
        var published = new PublishedWorkout(EntityId.New<PublishedWorkoutId>())
        {
            UserId = userId,
            Source = source,
            ExternalAccountId = externalAccountId,
            PlannedOn = plannedOn,
            Date = date,
            ExternalId = externalId,
            Fingerprint = fingerprint,
        };
        published.ValidateState();
        return published;
    }

    /// <summary>It was sent again. The id is a new one when the person had deleted it there.</summary>
    public void Update(DateOnly date, string externalId, string fingerprint)
    {
        Date = date;
        ExternalId = externalId;
        Fingerprint = fingerprint;
        ValidateState();
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureNotEmpty(Source);
        Asserts.EnsureNotEmpty(ExternalAccountId);
        Asserts.EnsureNotEmpty(ExternalId);
        Asserts.EnsureNotEmpty(Fingerprint);
    }
}

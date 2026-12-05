using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Reviews;

public readonly record struct YearInReviewDeliveryId(Guid Value) : IEntityId;

/// <summary>
/// The fact that a user was sent the year-in-review email for a year. The scheduler keeps no memory across restarts,
/// so this is what makes the email go out exactly once per user and year: one row per (user, year), unique.
/// </summary>
public class YearInReviewDelivery : AggregateRoot<YearInReviewDeliveryId>
{
    public const int MinYear = 2000;
    public const int MaxYear = 2100;

    public UserId UserId { get; private set; }
    public int Year { get; private set; }
    public DateTime SentAt { get; private set; }

    private YearInReviewDelivery() { }

    private YearInReviewDelivery(YearInReviewDeliveryId id, UserId userId, int year, DateTime sentAt) : base(id)
    {
        UserId = userId;
        Year = year;
        SentAt = sentAt;
    }

    public static YearInReviewDelivery Create(UserId userId, int year, DateTime sentAt)
    {
        var delivery = new YearInReviewDelivery(EntityId.New<YearInReviewDeliveryId>(), userId, year, sentAt);
        delivery.ValidateState();
        return delivery;
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        if (Year is < MinYear or > MaxYear)
            throw new ArgumentOutOfRangeException(nameof(Year), $"A review year lies between {MinYear} and {MaxYear}.");
    }
}

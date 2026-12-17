using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Reviews;

public readonly record struct RecapDeliveryId(Guid Value) : IEntityId;

public enum RecapKind
{
    Weekly,
    Monthly,
}

/// <summary>
/// The fact that a user was sent the recap email of one week or month. The scheduler keeps no memory across restarts,
/// so this is what makes each recap go out once: one row per (user, kind, first day of the period), unique.
/// </summary>
public class RecapDelivery : AggregateRoot<RecapDeliveryId>
{
    public UserId UserId { get; private set; }
    public RecapKind Kind { get; private set; }
    public DateOnly PeriodStart { get; private set; }
    public DateTime SentAt { get; private set; }

    private RecapDelivery() { }

    private RecapDelivery(RecapDeliveryId id, UserId userId, RecapKind kind, DateOnly periodStart, DateTime sentAt) : base(id)
    {
        UserId = userId;
        Kind = kind;
        PeriodStart = periodStart;
        SentAt = sentAt;
    }

    public static RecapDelivery Create(UserId userId, RecapKind kind, DateOnly periodStart, DateTime sentAt)
    {
        var delivery = new RecapDelivery(EntityId.New<RecapDeliveryId>(), userId, kind, periodStart, sentAt);
        delivery.ValidateState();
        return delivery;
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        Asserts.EnsureTrue(Enum.IsDefined(Kind));
    }
}

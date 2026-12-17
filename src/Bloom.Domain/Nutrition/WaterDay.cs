using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Nutrition;

public readonly record struct WaterDayId(Guid Value) : IEntityId;

/// <summary>What a user drank on one date. One per user per day, apart from <see cref="FoodDay"/>: drinking water
/// says nothing about whether the food log is complete.</summary>
public class WaterDay : AggregateRoot<WaterDayId>
{
    public const int MaxMl = 10_000;

    public UserId UserId { get; private set; }
    public DateOnly Date { get; private set; }
    public int Ml { get; private set; }

    private WaterDay() { }

    private WaterDay(WaterDayId id, UserId userId, DateOnly date) : base(id)
    {
        UserId = userId;
        Date = date;
    }

    public static WaterDay Create(UserId userId, DateOnly date)
    {
        var day = new WaterDay(EntityId.New<WaterDayId>(), userId, date);
        day.ValidateState();
        return day;
    }

    /// <summary>Sets the day's total, so sending the same change twice counts once.</summary>
    public void SetTotal(int ml)
    {
        if (ml is < 0 or > MaxMl) throw new ArgumentException($"Water must be between 0 and {MaxMl} ml.", nameof(ml));
        Ml = ml;
    }

    public override void ValidateState() => Asserts.EnsureTrue(UserId.Value != Guid.Empty);
}

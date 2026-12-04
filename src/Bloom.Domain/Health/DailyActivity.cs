using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Health;

public readonly record struct DailyActivityId(Guid Value) : IEntityId;

/// <summary>
/// One day of movement totals (steps, active energy, distance, floors, active minutes) as reported by one source.
/// Identified for imports by (user, source, external id).
/// </summary>
public class DailyActivity : AggregateRoot<DailyActivityId>, IHealthRecord
{
    public const int MaxSteps = 200_000;
    public const decimal MaxActiveKcal = 20_000m;
    public const decimal MaxDistanceM = 500_000m;
    public const int MaxFloors = 1_000;
    public const int MaxActiveMinutes = 1_440;

    public UserId UserId { get; private set; }
    public DateOnly Date { get; private set; }
    public HealthDataSource Source { get; private set; }
    public string ExternalId { get; private set; } = null!;
    public int? Steps { get; private set; }
    public decimal? ActiveKcal { get; private set; }
    public decimal? DistanceM { get; private set; }
    public int? Floors { get; private set; }
    public int? ActiveMinutes { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime UpdatedAt { get; private set; }

    private DailyActivity() { }

    private DailyActivity(DailyActivityId id, UserId userId, DateOnly date, HealthDataSource source, string externalId) : base(id)
    {
        UserId = userId;
        Date = date;
        Source = source;
        ExternalId = HealthValidation.NormalizeExternalId(externalId);
        CreatedAt = UpdatedAt = DateTime.UtcNow;
    }

    public static DailyActivity Create(UserId userId, DateOnly date, HealthDataSource source, string externalId,
        int? steps = null, decimal? activeKcal = null, decimal? distanceM = null, int? floors = null, int? activeMinutes = null)
    {
        var a = new DailyActivity(EntityId.New<DailyActivityId>(), userId, date, source, externalId);
        a.Apply(steps, activeKcal, distanceM, floors, activeMinutes);
        a.ValidateState();
        return a;
    }

    /// <summary>
    /// A fresh reading for the same day from the same source: replaces every metric (a null clears it),
    /// because the source's latest snapshot is the truth for that day.
    /// </summary>
    public void Update(int? steps, decimal? activeKcal, decimal? distanceM, int? floors, int? activeMinutes)
    {
        Apply(steps, activeKcal, distanceM, floors, activeMinutes);
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    private void Apply(int? steps, decimal? activeKcal, decimal? distanceM, int? floors, int? activeMinutes)
    {
        Steps = steps;
        ActiveKcal = HealthValidation.Round(activeKcal, 1);
        DistanceM = HealthValidation.Round(distanceM, 1);
        Floors = floors;
        ActiveMinutes = activeMinutes;
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        HealthValidation.InRange(Steps, 0, MaxSteps, nameof(Steps));
        HealthValidation.InRange(ActiveKcal, 0, MaxActiveKcal, nameof(ActiveKcal));
        HealthValidation.InRange(DistanceM, 0, MaxDistanceM, nameof(DistanceM));
        HealthValidation.InRange(Floors, 0, MaxFloors, nameof(Floors));
        HealthValidation.InRange(ActiveMinutes, 0, MaxActiveMinutes, nameof(ActiveMinutes));
        if (Steps is null && ActiveKcal is null && DistanceM is null && Floors is null && ActiveMinutes is null)
            throw new ArgumentException("At least one activity metric is required.");
    }
}

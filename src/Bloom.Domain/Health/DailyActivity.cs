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
    /// <summary>A day has no more minutes than this; the other totals have no upper limit.</summary>
    public const int MinutesPerDay = 1_440;

    public UserId UserId { get; private set; }
    public DateOnly Date { get; private set; }
    public HealthDataSource Source { get; private set; }
    public string ExternalId { get; private set; } = null!;
    public int? Steps { get; private set; }
    public decimal? ActiveKcal { get; private set; }
    public decimal? DistanceM { get; private set; }
    public int? Floors { get; private set; }
    /// <summary>Minutes of at least moderate movement: moderate and vigorous together, never light.</summary>
    public int? ActiveMinutes { get; private set; }
    /// <summary>The vigorous part of <see cref="ActiveMinutes"/>; null when the source doesn't split them.</summary>
    public int? VigorousMinutes { get; private set; }
    /// <summary>Light movement, apart from <see cref="ActiveMinutes"/>; null when the source doesn't say.</summary>
    public int? LightMinutes { get; private set; }
    /// <summary>
    /// The day's minutes towards the WHO's 150 to 300 a week: a vigorous minute counts as two moderate ones
    /// (WHO guidelines on physical activity, 2020), light ones don't count.
    /// </summary>
    public int? GuidelineMinutes => ActiveMinutes + (VigorousMinutes ?? 0);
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
        int? steps = null, decimal? activeKcal = null, decimal? distanceM = null, int? floors = null, int? activeMinutes = null,
        int? vigorousMinutes = null, int? lightMinutes = null)
    {
        var a = new DailyActivity(EntityId.New<DailyActivityId>(), userId, date, source, externalId);
        a.Apply(steps, activeKcal, distanceM, floors, activeMinutes, vigorousMinutes, lightMinutes);
        a.ValidateState();
        return a;
    }

    /// <summary>
    /// A fresh reading for the same day from the same source: replaces every metric (a null clears it),
    /// because the source's latest snapshot is the truth for that day.
    /// </summary>
    public void Update(int? steps, decimal? activeKcal, decimal? distanceM, int? floors, int? activeMinutes, int? vigorousMinutes = null, int? lightMinutes = null)
    {
        Apply(steps, activeKcal, distanceM, floors, activeMinutes, vigorousMinutes, lightMinutes);
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    /// <summary>A new step count from a source that sends each total on its own; the day's other metrics stay.</summary>
    public void UpdateSteps(int steps) => Update(steps, ActiveKcal, DistanceM, Floors, ActiveMinutes, VigorousMinutes, LightMinutes);

    /// <summary>New active minutes from a source that sends each total on its own; the day's other metrics stay.</summary>
    public void UpdateActiveMinutes(int activeMinutes, int? vigorousMinutes, int? lightMinutes) =>
        Update(Steps, ActiveKcal, DistanceM, Floors, activeMinutes, vigorousMinutes, lightMinutes);

    private void Apply(int? steps, decimal? activeKcal, decimal? distanceM, int? floors, int? activeMinutes, int? vigorousMinutes, int? lightMinutes)
    {
        Steps = steps;
        ActiveKcal = HealthValidation.Round(activeKcal, 1);
        DistanceM = HealthValidation.Round(distanceM, 1);
        Floors = floors;
        ActiveMinutes = activeMinutes;
        VigorousMinutes = vigorousMinutes;
        LightMinutes = lightMinutes;
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        HealthValidation.NotNegative(Steps, nameof(Steps));
        HealthValidation.NotNegative(ActiveKcal, nameof(ActiveKcal));
        HealthValidation.NotNegative(DistanceM, nameof(DistanceM));
        HealthValidation.NotNegative(Floors, nameof(Floors));
        HealthValidation.InRange(ActiveMinutes, 0, MinutesPerDay, nameof(ActiveMinutes));
        HealthValidation.InRange(LightMinutes, 0, MinutesPerDay, nameof(LightMinutes));
        HealthValidation.InRange(VigorousMinutes, 0, ActiveMinutes ?? 0, nameof(VigorousMinutes));
        if (Steps is null && ActiveKcal is null && DistanceM is null && Floors is null && ActiveMinutes is null && LightMinutes is null)
            throw new ArgumentException("At least one activity metric is required.");
    }
}

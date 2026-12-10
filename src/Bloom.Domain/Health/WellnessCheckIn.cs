using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace Bloom.Domain.Health;

public readonly record struct WellnessCheckInId(Guid Value) : IEntityId;

/// <summary>
/// How someone felt before training on a day (#89): five items from 1 to 5, after Hooper and McLean. One per day. For
/// fatigue, soreness and stress a 5 is the worst; for sleep quality and mood it is the best.
/// </summary>
public class WellnessCheckIn : AggregateRoot<WellnessCheckInId>
{
    public const int Lowest = 1;
    public const int Highest = 5;

    public UserId UserId { get; private set; }
    public DateOnly Date { get; private set; }
    public int Fatigue { get; private set; }
    public int SleepQuality { get; private set; }
    public int Soreness { get; private set; }
    public int Stress { get; private set; }
    public int Mood { get; private set; }
    public DateTime UpdatedAt { get; private set; }

    /// <summary>The five items added up with the good end high: 5 (worst) to 25 (best).</summary>
    public int Score => (6 - Fatigue) + SleepQuality + (6 - Soreness) + (6 - Stress) + Mood;

    private WellnessCheckIn() { }

    private WellnessCheckIn(WellnessCheckInId id, UserId userId, DateOnly date) : base(id)
    {
        UserId = userId;
        Date = date;
    }

    public static WellnessCheckIn Create(UserId userId, DateOnly date, int fatigue, int sleepQuality, int soreness, int stress, int mood)
    {
        var checkIn = new WellnessCheckIn(EntityId.New<WellnessCheckInId>(), userId, date);
        checkIn.Answer(fatigue, sleepQuality, soreness, stress, mood);
        return checkIn;
    }

    /// <summary>Answers again on the same day: replaces the earlier answers.</summary>
    public void Answer(int fatigue, int sleepQuality, int soreness, int stress, int mood)
    {
        Fatigue = fatigue;
        SleepQuality = sleepQuality;
        Soreness = soreness;
        Stress = stress;
        Mood = mood;
        UpdatedAt = DateTime.UtcNow;
        ValidateState();
    }

    public override void ValidateState()
    {
        Asserts.EnsureNotEmpty(UserId);
        HealthValidation.InRange(Fatigue, Lowest, Highest, nameof(Fatigue));
        HealthValidation.InRange(SleepQuality, Lowest, Highest, nameof(SleepQuality));
        HealthValidation.InRange(Soreness, Lowest, Highest, nameof(Soreness));
        HealthValidation.InRange(Stress, Lowest, Highest, nameof(Stress));
        HealthValidation.InRange(Mood, Lowest, Highest, nameof(Mood));
    }
}

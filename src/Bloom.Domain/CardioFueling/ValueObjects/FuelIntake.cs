using Bloom.Domain.Shared;

namespace Bloom.Domain.CardioFueling.ValueObjects;

public enum Stomach
{
    Fine,
    Off,
    Bad,
}

/// <summary>What was taken during one workout and how the stomach took it.</summary>
public record FuelIntake : ValueObject
{
    public Guid WorkoutId { get; init; }
    public DateTime At { get; init; }
    public int Minutes { get; init; }
    public int Grams { get; init; }
    public Stomach Stomach { get; init; }

    private FuelIntake() { }

    public static FuelIntake Create(Guid workoutId, DateTime at, int minutes, int grams, Stomach stomach)
    {
        var intake = new FuelIntake { WorkoutId = workoutId, At = at, Minutes = minutes, Grams = grams, Stomach = stomach };
        intake.Validate();
        return intake;
    }

    private void Validate()
    {
        if (Minutes is < 1 or > 2880) throw new ArgumentException("The session time must be between 1 minute and 48 hours.");
        if (Grams is < 0 or > 5000) throw new ArgumentException("The grams must be between 0 and 5000.");
        if (!Enum.IsDefined(Stomach)) throw new ArgumentException("Unknown answer about the stomach.");
    }
}

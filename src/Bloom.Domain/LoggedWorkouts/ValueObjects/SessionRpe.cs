using Bloom.Domain.Shared;

namespace Bloom.Domain.LoggedWorkouts.ValueObjects;

/// <summary>How hard a whole session felt, on Foster's CR-10 scale (0 = rest, 10 = maximal).</summary>
public record SessionRpe : ValueObject
{
    public const int Min = 0;
    public const int Max = 10;

    public int Value { get; init; }

    private SessionRpe() { }

    private SessionRpe(int value)
    {
        Value = value;
    }

    public static SessionRpe Create(int value)
    {
        var rpe = new SessionRpe(value);
        rpe.Validate();
        return rpe;
    }

    private void Validate()
    {
        Asserts.EnsureNotNegative(Value);
        Asserts.EnsureLessThan(Value, Max + 1);
    }
}

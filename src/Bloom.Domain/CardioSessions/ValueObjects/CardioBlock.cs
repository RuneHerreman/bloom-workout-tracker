using Bloom.Domain.Shared;

namespace Bloom.Domain.CardioSessions.ValueObjects;

/// <summary>Steps done <see cref="Repeats"/> times in a row. A single step is a block of one repeat.</summary>
public record CardioBlock : ValueObject
{
    public const int MaxRepeats = 50;
    public const int MaxSteps = 10;

    public int Repeats { get; init; }
    public IReadOnlyList<CardioStep> Steps => _steps.AsReadOnly();

    private List<CardioStep> _steps = [];

    private CardioBlock() { }

    public static CardioBlock Create(int repeats, IEnumerable<CardioStep> steps)
    {
        var list = steps.ToList();
        if (repeats is < 1 or > MaxRepeats) throw new ArgumentException($"A block repeats 1 to {MaxRepeats} times.");
        if (list.Count is 0 or > MaxSteps) throw new ArgumentException($"A block has 1 to {MaxSteps} steps.");
        return new CardioBlock { Repeats = repeats, _steps = list };
    }

    /// <summary>Every step in the order it is done, repeats unrolled.</summary>
    public IEnumerable<CardioStep> Unrolled() => Enumerable.Range(0, Repeats).SelectMany(_ => _steps);
}

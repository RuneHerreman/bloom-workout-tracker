namespace Bloom.Domain.Shared.ValueObjects;

/// <summary>
/// Membership of a superset or circuit: a letter shared by every exercise in the group ("A") and the
/// 1-based position inside it, so the exercises read A1, A2, A3 and the logger walks them in that order.
/// </summary>
public record ExerciseGroup : ValueObject
{
    public const int MaxLetters = 26;

    public string Letter { get; init; } = string.Empty;
    public int Position { get; init; }

    private ExerciseGroup() { }

    private ExerciseGroup(string letter, int position)
    {
        Letter = letter;
        Position = position;
    }

    public static ExerciseGroup Create(string letter, int position)
    {
        var group = new ExerciseGroup(letter?.Trim().ToUpperInvariant() ?? string.Empty, position);
        group.Validate();
        return group;
    }

    /// <summary>The label shown to the lifter, e.g. "A1".</summary>
    public string Label => $"{Letter}{Position}";

    private void Validate()
    {
        if (Letter.Length != 1 || Letter[0] is < 'A' or > 'Z')
            throw new ArgumentException("Group letter must be a single letter A-Z.", nameof(Letter));
        Asserts.EnsureGreaterThan(Position, 0);
    }
}

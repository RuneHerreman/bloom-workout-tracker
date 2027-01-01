using Bloom.Domain.Shared;

namespace Bloom.Domain.CardioFueling.ValueObjects;

/// <summary>The hills of the run: its length and the height at evenly spread points, first to last.</summary>
public record RaceCourse : ValueObject
{
    public const int MaxPoints = 500;

    public int LengthM { get; init; }
    public IReadOnlyList<int> HeightsM { get; init; } = [];

    private RaceCourse() { }

    public static RaceCourse Create(int lengthM, IReadOnlyList<int> heightsM)
    {
        var course = new RaceCourse { LengthM = lengthM, HeightsM = [.. heightsM] };
        course.Validate();
        return course;
    }

    private void Validate()
    {
        if (LengthM is < 100 or > 500_000) throw new ArgumentException("A course is 100 m to 500 km long.");
        if (HeightsM.Count is < 2 or > MaxPoints) throw new ArgumentException($"A course has 2 to {MaxPoints} heights.");
        if (HeightsM.Any(h => h is < -500 or > 9000)) throw new ArgumentException("A height is -500 to 9000 m.");
    }
}

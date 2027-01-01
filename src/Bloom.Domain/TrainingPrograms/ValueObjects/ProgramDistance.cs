using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>How far the session on a weekday goes in one week of the program, instead of its template's distance.</summary>
public record ProgramDistance : ValueObject
{
    public DayOfWeek Weekday { get; init; }
    public decimal Km { get; init; }

    private ProgramDistance() { }

    public static ProgramDistance Create(DayOfWeek weekday, decimal km)
    {
        if (!Enum.IsDefined(weekday)) throw new ArgumentException("Pick a weekday.");
        if (km is <= 0 or > ProgramWeek.MaxKm) throw new ArgumentException($"A session is 0 to {ProgramWeek.MaxKm} km.");
        return new ProgramDistance { Weekday = weekday, Km = km };
    }
}

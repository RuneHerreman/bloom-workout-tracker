using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>From the week of <see cref="From"/> on, the program is <see cref="Weeks"/> weeks behind the calendar (#395).</summary>
public record ProgramShift : ValueObject
{
    /// <summary>A Monday.</summary>
    public DateOnly From { get; init; }
    public int Weeks { get; init; }

    private ProgramShift() { }

    public static ProgramShift Create(DateOnly from, int weeks)
    {
        var shift = new ProgramShift { From = from, Weeks = weeks };
        shift.Validate();
        return shift;
    }

    private void Validate()
    {
        if (From.DayOfWeek != DayOfWeek.Monday) throw new ArgumentException("A program shifts by whole weeks.");
        if (Weeks < 1) throw new ArgumentException("A program only shifts back.");
    }
}

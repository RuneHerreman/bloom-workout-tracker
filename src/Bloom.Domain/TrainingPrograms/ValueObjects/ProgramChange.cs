using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>The workout planned on <see cref="Date"/> moved to <see cref="To"/>, or skipped when that is null.</summary>
public record ProgramChange : ValueObject
{
    public DateOnly Date { get; init; }
    public DateOnly? To { get; init; }

    private ProgramChange() { }

    public static ProgramChange Create(DateOnly date, DateOnly? to)
    {
        var change = new ProgramChange { Date = date, To = to };
        change.Validate();
        return change;
    }

    private void Validate()
    {
        if (To == Date) throw new ArgumentException("That is the same day.");
    }
}

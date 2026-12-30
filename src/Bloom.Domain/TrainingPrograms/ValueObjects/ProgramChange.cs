using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>The workout planned on <see cref="Date"/> moved to <see cref="To"/>, or skipped when that is null.</summary>
public record ProgramChange : ValueObject
{
    public DateOnly Date { get; init; }
    public DateOnly? To { get; init; }
    /// <summary>Skipped because of being sick (#395): getting better brings back the ones still to come.</summary>
    public bool Sick { get; init; }

    private ProgramChange() { }

    public static ProgramChange Create(DateOnly date, DateOnly? to, bool sick = false)
    {
        var change = new ProgramChange { Date = date, To = to, Sick = sick };
        change.Validate();
        return change;
    }

    private void Validate()
    {
        if (To == Date) throw new ArgumentException("That is the same day.");
        if (Sick && To is not null) throw new ArgumentException("A workout is moved, or skipped for being sick.");
    }
}

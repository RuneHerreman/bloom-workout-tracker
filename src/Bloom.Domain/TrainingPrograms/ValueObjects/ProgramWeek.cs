using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>What one week changes in every template: reps in reserve and sets up or down.</summary>
public record ProgramWeek : ValueObject
{
    public const int MaxDelta = 5;

    public int RirDelta { get; init; }
    public int SetDelta { get; init; }
    /// <summary>A lighter week. A coaching convention, not a research result.</summary>
    public bool Deload { get; init; }

    private ProgramWeek() { }

    public static ProgramWeek Create(int rirDelta = 0, int setDelta = 0, bool deload = false)
    {
        var week = new ProgramWeek { RirDelta = rirDelta, SetDelta = setDelta, Deload = deload };
        week.Validate();
        return week;
    }

    private void Validate()
    {
        if (Math.Abs(RirDelta) > MaxDelta || Math.Abs(SetDelta) > MaxDelta)
            throw new ArgumentException($"A week changes RIR and sets by at most {MaxDelta}.");
    }
}

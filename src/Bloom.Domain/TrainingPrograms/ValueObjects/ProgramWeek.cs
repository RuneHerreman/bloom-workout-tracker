using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>What one week asks of every template: one RIR for the working sets, and reps and sets up or down.</summary>
public record ProgramWeek : ValueObject
{
    public const int MaxDelta = 5;
    public const int MaxRir = 5;

    /// <summary>The reps in reserve for every working set this week; null keeps each template's own.</summary>
    public int? Rir { get; init; }
    public int RepsDelta { get; init; }
    public int SetDelta { get; init; }
    /// <summary>A lighter week: fewer sets. A coaching convention, not a research result.</summary>
    public bool Deload { get; init; }

    private ProgramWeek() { }

    public static ProgramWeek Create(int? rir = null, int repsDelta = 0, int setDelta = 0, bool deload = false)
    {
        var week = new ProgramWeek { Rir = rir, RepsDelta = repsDelta, SetDelta = setDelta, Deload = deload };
        week.Validate();
        return week;
    }

    private void Validate()
    {
        if (Rir is < 0 or > MaxRir)
            throw new ArgumentException($"A week's RIR is 0 to {MaxRir}.");
        if (Math.Abs(RepsDelta) > MaxDelta || Math.Abs(SetDelta) > MaxDelta)
            throw new ArgumentException($"A week changes reps and sets by at most {MaxDelta}.");
    }
}

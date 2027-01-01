using Bloom.Domain.Shared;

namespace Bloom.Domain.TrainingPrograms.ValueObjects;

/// <summary>What one week asks of every template: one RIR for the working sets, and reps and sets up or down.</summary>
public record ProgramWeek : ValueObject
{
    public const int MaxDelta = 5;
    public const int MaxRir = 5;
    /// <summary>A week grows its cardio volume by at most this much over the last non-recovery week (a common running rule of thumb, not a guarantee against injury).</summary>
    public const decimal MaxGrowth = 0.10m;
    public const decimal MaxKm = 500m;

    /// <summary>The most a week may ask after one of <paramref name="previousKm"/>, rounded down to 0.1 km.</summary>
    public static decimal MaxNextKm(decimal previousKm) => Math.Floor(previousKm * (1 + MaxGrowth) * 10) / 10;

    /// <summary>The reps in reserve for every working set this week; null keeps each template's own.</summary>
    public int? Rir { get; init; }
    public int RepsDelta { get; init; }
    public int SetDelta { get; init; }
    /// <summary>A lighter week: fewer sets. A coaching convention, not a research result.</summary>
    public bool Deload { get; init; }
    /// <summary>The cardio volume the week aims for, in km; null = no target. A deload week is the recovery week (#352).</summary>
    public decimal? CardioKm { get; init; }

    /// <summary>How far each day's cardio goes this week, for a plan built towards a race; a day without one keeps its template.</summary>
    public IReadOnlyList<ProgramDistance> Distances => _distances ?? [];
    /// <summary>Null on a program from before it existed.</summary>
    private readonly List<ProgramDistance>? _distances = [];

    private ProgramWeek() { }

    public static ProgramWeek Create(int? rir = null, int repsDelta = 0, int setDelta = 0, bool deload = false, decimal? cardioKm = null,
        IEnumerable<ProgramDistance>? distances = null)
    {
        var week = new ProgramWeek { Rir = rir, RepsDelta = repsDelta, SetDelta = setDelta, Deload = deload, CardioKm = cardioKm };
        week._distances!.AddRange(distances ?? []);
        week.Validate();
        return week;
    }

    private void Validate()
    {
        if (Rir is < 0 or > MaxRir)
            throw new ArgumentException($"A week's RIR is 0 to {MaxRir}.");
        if (Math.Abs(RepsDelta) > MaxDelta || Math.Abs(SetDelta) > MaxDelta)
            throw new ArgumentException($"A week changes reps and sets by at most {MaxDelta}.");
        if (CardioKm is <= 0 or > MaxKm) throw new ArgumentException($"A week's cardio is 0 to {MaxKm} km.");
        if (Distances.Select(d => d.Weekday).Distinct().Count() != Distances.Count) throw new ArgumentException("A weekday has one distance.");
    }
}

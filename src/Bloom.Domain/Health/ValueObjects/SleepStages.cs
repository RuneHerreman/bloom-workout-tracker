using Bloom.Domain.Shared;

namespace Bloom.Domain.Health.ValueObjects;

/// <summary>
/// A night over time (a hypnogram), columnar and in time order: stretch i is <see cref="Kinds"/>[i] from
/// <see cref="StartS"/>[i] to <see cref="EndS"/>[i] seconds after the sleep's start.
/// </summary>
public record SleepStages : ValueObject
{
    /// <summary>A night of 30-second epochs that change at every one; real nights have a few dozen.</summary>
    public const int MaxSpans = 2_880;
    private const int MaxSeconds = 24 * 60 * 60;

    public int[] Kinds { get; init; } = [];
    public int[] StartS { get; init; } = [];
    public int[] EndS { get; init; } = [];

    private SleepStages() { }

    public int Count => Kinds.Length;

    public IEnumerable<SleepStageSpan> Spans => Kinds.Select((k, i) => new SleepStageSpan((SleepStageKind)k, StartS[i], EndS[i]));

    public static SleepStages Create(IEnumerable<SleepStageSpan> spans)
    {
        var sorted = spans.OrderBy(s => s.StartS).ToList();
        if (sorted.Count is 0 or > MaxSpans) throw new ArgumentException($"A night has between 1 and {MaxSpans} stage stretches.", nameof(spans));
        foreach (var s in sorted)
        {
            if (!Enum.IsDefined(s.Kind)) throw new ArgumentOutOfRangeException(nameof(spans), "Unknown sleep stage.");
            if (s.StartS < 0 || s.EndS <= s.StartS || s.EndS > MaxSeconds)
                throw new ArgumentOutOfRangeException(nameof(spans), "A stage stretch ends after it starts, inside one day.");
        }
        return new SleepStages
        {
            Kinds = [.. sorted.Select(s => (int)s.Kind)],
            StartS = [.. sorted.Select(s => s.StartS)],
            EndS = [.. sorted.Select(s => s.EndS)],
        };
    }
}

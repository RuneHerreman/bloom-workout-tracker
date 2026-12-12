using Bloom.Domain.Shared;

namespace Bloom.Domain.Health.ValueObjects;

/// <summary>
/// The heart-rate samples of one day, columnar and in time order: <see cref="OffsetsS"/>[i] is the number of seconds after
/// the day's start (UTC midnight) at which <see cref="Bpm"/>[i] was measured.
/// </summary>
public record HeartRateSamples : ValueObject
{
    public const int MaxPerDay = 86_400;

    public int[] OffsetsS { get; init; } = [];
    public int[] Bpm { get; init; } = [];

    private HeartRateSamples() { }

    public int Count => Bpm.Length;

    public static HeartRateSamples Create(IReadOnlyList<int> offsetsS, IReadOnlyList<int> bpm)
    {
        if (offsetsS.Count != bpm.Count) throw new ArgumentException("One offset per heart rate value.", nameof(bpm));
        if (bpm.Count is 0 or > MaxPerDay) throw new ArgumentException($"A day has between 1 and {MaxPerDay} heart-rate samples.", nameof(bpm));
        for (var i = 0; i < bpm.Count; i++)
        {
            if (offsetsS[i] is < 0 or >= 86_400) throw new ArgumentOutOfRangeException(nameof(offsetsS), "A sample lies inside its day.");
            if (i > 0 && offsetsS[i] <= offsetsS[i - 1]) throw new ArgumentException("Samples are in strictly increasing time order.", nameof(offsetsS));
            if (bpm[i] is < 1 or > 300) throw new ArgumentOutOfRangeException(nameof(bpm), "Heart rate is between 1 and 300 bpm.");
        }
        return new HeartRateSamples { OffsetsS = [.. offsetsS], Bpm = [.. bpm] };
    }
}

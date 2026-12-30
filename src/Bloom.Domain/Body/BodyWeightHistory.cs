namespace Bloom.Domain.Body;

/// <summary>What someone weighed on any day, from their weigh-ins.</summary>
public sealed class BodyWeightHistory
{
    private readonly DateOnly[] _dates;
    private readonly decimal[] _kg;
    private readonly decimal? _profileKg;

    /// <param name="profileKg">The profile's weight, used when there is no weigh-in at all.</param>
    public BodyWeightHistory(IEnumerable<(DateOnly Date, decimal Kg)> weighIns, decimal? profileKg)
    {
        var sorted = weighIns.OrderBy(w => w.Date).ToList();
        _dates = [.. sorted.Select(w => w.Date)];
        _kg = [.. sorted.Select(w => w.Kg)];
        _profileKg = profileKg;
    }

    /// <summary>The last weigh-in up to that day, else the first one after it, else the profile's weight; null when nothing is known.</summary>
    public decimal? On(DateOnly day)
    {
        if (_dates.Length == 0) return _profileKg;
        var i = Array.BinarySearch(_dates, day);
        if (i < 0) i = ~i - 1;
        return _kg[Math.Max(0, i)];
    }
}

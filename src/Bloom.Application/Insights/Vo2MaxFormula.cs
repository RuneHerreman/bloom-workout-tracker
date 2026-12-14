namespace Bloom.Application.Insights;

/// <summary>
/// Daniels and Gilbert's formula (the VDOT tables): what a run of a given distance and time says about VO2 max (#211).
/// It assumes a near all-out effort on flat ground.
/// </summary>
public static class Vo2MaxFormula
{
    /// <summary>VO2 max in ml/kg/min.</summary>
    public static double Estimate(double distanceM, double durationS)
    {
        var t = durationS / 60;
        var v = distanceM / t;
        var vo2 = -4.60 + 0.182258 * v + 0.000104 * v * v;
        var shareOfMax = 0.8 + 0.1894393 * Math.Exp(-0.012778 * t) + 0.2989558 * Math.Exp(-0.1932605 * t);
        return vo2 / shareOfMax;
    }
}

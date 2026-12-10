using Bloom.Domain.Users;

namespace Bloom.Application.TrainingLoad;

/// <param name="FitnessDays">Time constant of fitness, in days.</param>
/// <param name="FatigueDays">Time constant of fatigue, in days. 42 and 7 are the conventional values of the Banister
/// impulse-response model (https://www.trainingpeaks.com/coach-blog/a-coachs-guide-to-atl-ctl-tsb/).</param>
/// <param name="MinutesPerSet">
/// How long one strength set with its rest counts for: Bloom doesn't record how long a strength session took, and
/// session-RPE needs it. An estimate of our own, not from research.
/// </param>
public sealed record TrainingLoadOptions(int FitnessDays = 42, int FatigueDays = 7, double MinutesPerSet = 3);

/// <summary>The formulas behind training load (#87), explained to the user on /methods. Pure, so they are tested on fixed vectors.</summary>
public static class TrainingLoadMath
{
    /// <summary>Foster's session-RPE: CR-10 rating × minutes (Foster et al. 2001, J Strength Cond Res 15:109).</summary>
    public static double SessionRpeLoad(int rpe, double minutes) => rpe * minutes;

    /// <summary>One day of an exponentially weighted average: it moves 1/<paramref name="days"/> of the way to today's load.</summary>
    public static double Ewma(double yesterday, double load, int days) => yesterday + (load - yesterday) / days;

    /// <summary>
    /// Banister's TRIMP: minutes × HRr × 0.64·e^(1.92·HRr) for men, 0.86·e^(1.67·HRr) for women, with HRr the share of
    /// the heart-rate reserve used (Banister 1991; Morton, Fitz-Clarke and Banister 1990, J Appl Physiol 69:1171).
    /// </summary>
    public static double BanisterTrimp(double minutes, double avgHr, double restingHr, double maxHr, Sex sex)
    {
        var reserve = Math.Clamp((avgHr - restingHr) / (maxHr - restingHr), 0, 1);
        var (k, b) = sex == Sex.Male ? (0.64, 1.92) : (0.86, 1.67);
        return minutes * reserve * k * Math.Exp(b * reserve);
    }

    /// <summary>Edwards' zone TRIMP: minutes in zone 1 × 1, up to zone 5 × 5 (Edwards 1993, The Heart Rate Monitor Book).</summary>
    public static double EdwardsTrimp(IReadOnlyList<double> zoneSeconds) =>
        zoneSeconds.Select((seconds, i) => seconds / 60 * (i + 1)).Sum();
}

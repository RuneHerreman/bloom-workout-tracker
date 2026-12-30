using Bloom.Domain.Users;

namespace Bloom.Application.TrainingLoad;

/// <param name="FitnessDays">Time constant of fitness, in days.</param>
/// <param name="FatigueDays">Time constant of fatigue, in days. 42 and 7 are the conventional values of the Banister
/// impulse-response model (https://www.trainingpeaks.com/coach-blog/a-coachs-guide-to-atl-ctl-tsb/).</param>
/// <param name="MinutesPerSet">
/// How long one strength set with its rest counts for, when the session's length wasn't recorded: session-RPE needs one. An estimate of our own, not from research.
/// </param>
public sealed record TrainingLoadOptions(int FitnessDays = 42, int FatigueDays = 7, double MinutesPerSet = 3);

/// <summary>The formulas behind training load (#87), explained to the user on /methods. Pure, so they are tested on fixed vectors.</summary>
public static class TrainingLoadMath
{
    /// <summary>Foster's session-RPE: CR-10 rating × minutes (Foster et al. 2001, J Strength Cond Res 15:109).</summary>
    public static double SessionRpeLoad(int rpe, double minutes) => rpe * minutes;

    /// <summary>
    /// How hard a session was on the CR-10 scale, estimated from its average heart rate as a share of the heart-rate reserve, for
    /// everyday activity nobody rates (#392). The classes are the ACSM's: very light under 30%, light 30-39%, moderate 40-59%, vigorous
    /// 60-89%, near maximal from 90% (ACSM's Guidelines for Exercise Testing and Prescription, 11th ed. 2021; Garber et al. 2011,
    /// Med Sci Sports Exerc 43:1334). Neither gives a CR-10 number: each class gets the rating whose words fit in Foster's scale
    /// (1 very easy, 2 easy, 3 moderate, 5 hard, 8 between very hard and maximal), which is our own reading.
    /// </summary>
    public static int EstimatedEffort(double avgHr, double restingHr, double maxHr) => ((avgHr - restingHr) / (maxHr - restingHr)) switch
    {
        < 0.3 => 1,
        < 0.4 => 2,
        < 0.6 => 3,
        < 0.9 => 5,
        _ => 8,
    };

    /// <summary>One day of an exponentially weighted average: it moves 1/<paramref name="days"/> of the way to today's load.</summary>
    public static double Ewma(double yesterday, double load, int days) => yesterday + (load - yesterday) / days;

    /// <summary>
    /// The average an <see cref="Ewma"/> started from 0 stands for after <paramref name="updates"/> days: divided by the share
    /// of its weight that is on real days. Without it the first months read low, and fitness more than fatigue, so form
    /// showed a steady training week as deep fatigue.
    /// </summary>
    public static double FromStart(double ewma, int updates, int days) =>
        updates <= 0 ? 0 : ewma / (1 - Math.Pow(1 - 1.0 / days, updates));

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

    /// <summary>
    /// The same for a whole activity, zone by zone. The formula climbs steeply, so intervals ask more than their average heart rate
    /// says (about 11% on 4 × 4 minutes). Each zone counts at its middle, all moved by the same amount so that together they still give
    /// the average that was measured. Without time in zone the average is all there is.
    /// </summary>
    public static double BanisterTrimp(double minutes, double avgHr, IReadOnlyList<double>? zoneSeconds, IReadOnlyList<int> upperBounds,
        double restingHr, double maxHr, Sex sex)
    {
        var total = zoneSeconds?.Sum() ?? 0;
        if (total <= 0) return BanisterTrimp(minutes, avgHr, restingHr, maxHr, sex);
        double Middle(int zone) => zone == 0 ? upperBounds[0] - (upperBounds[1] - upperBounds[0]) / 2.0
            : ((zone < upperBounds.Count ? upperBounds[zone] : Math.Max(maxHr, upperBounds[^1])) + upperBounds[zone - 1]) / 2.0;
        var middles = zoneSeconds!.Select((_, zone) => Middle(zone)).ToList();
        var shift = avgHr - middles.Select((m, i) => m * zoneSeconds![i] / total).Sum();
        return middles.Select((m, i) => BanisterTrimp(minutes * zoneSeconds![i] / total, m + shift, restingHr, maxHr, sex)).Sum();
    }

    /// <summary>Edwards' zone TRIMP: minutes in zone 1 × 1, up to zone 5 × 5 (Edwards 1993, The Heart Rate Monitor Book).</summary>
    public static double EdwardsTrimp(IReadOnlyList<double> zoneSeconds) =>
        zoneSeconds.Select((seconds, i) => seconds / 60 * (i + 1)).Sum();
}

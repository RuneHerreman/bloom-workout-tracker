namespace Bloom.Application.Nutrition;

/// <summary>
/// Where weight goes at a steady intake (#303). Pure maths, no I/O; explained on <c>/methods</c>.
/// Each week the gap between intake and expenditure moves weight by gap × 7 ÷ <see cref="Expenditure.KcalPerKg"/>, and
/// expenditure follows the weight: <see cref="KcalPerKgOfWeight"/> kcal a day for every kg lost or gained.
/// </summary>
public static class WeightProjection
{
    /// <summary>
    /// What a day's expenditure changes per kg of body weight gained or lost: a lighter body burns less. About 22 kcal/kg
    /// (Hall et al. 2011, Lancet 378:826-837, the dynamic model of weight change).
    /// </summary>
    public const double KcalPerKgOfWeight = 22;

    /// <summary>The scatter of weekly expenditure (kcal a day) assumed when there is too little history to measure it.</summary>
    public const double UnknownExpenditureSdKcal = 250;
    /// <summary>The scatter of the weight trend (kg) assumed without enough weigh-ins.</summary>
    public const double UnknownWeightSdKg = 0.6;
    /// <summary>The band is one standard deviation each side: about two in three outcomes land inside it.</summary>
    public const double BandSds = 1;

    public sealed record Week(int Number, double WeightKg, double LowKg, double HighKg, double ExpenditureKcal);

    /// <param name="TrainingKcalPerDay">What the training changes add (or take) off a day's expenditure.</param>
    /// <param name="ExpenditureSdKcal">How much the person's own daily expenditure estimate scatters from week to week.</param>
    /// <param name="WeightSdKg">How far weigh-ins scatter around the trend.</param>
    public static IReadOnlyList<Week> Project(
        double startWeightKg, double expenditureKcal, double intakeKcal, int weeks, double trainingKcalPerDay,
        double expenditureSdKcal, double weightSdKg)
    {
        var result = new List<Week>(weeks);
        var weight = startWeightKg;
        for (var week = 1; week <= weeks; week++)
        {
            var expenditure = expenditureKcal + trainingKcalPerDay - KcalPerKgOfWeight * (startWeightKg - weight);
            weight += (intakeKcal - expenditure) * 7 / Expenditure.KcalPerKg;

            // A wrong estimate stays wrong, so its error adds up week after week; the weigh-in scatter does not.
            var drift = expenditureSdKcal * 7 * week / Expenditure.KcalPerKg;
            var band = BandSds * Math.Sqrt(drift * drift + weightSdKg * weightSdKg);
            result.Add(new Week(week, weight, weight - band, weight + band, expenditure));
        }
        return result;
    }

    /// <summary>The standard deviation of a set of values; null with fewer than two.</summary>
    public static double? Sd(IReadOnlyCollection<double> values)
    {
        if (values.Count < 2) return null;
        var mean = values.Average();
        return Math.Sqrt(values.Sum(v => (v - mean) * (v - mean)) / (values.Count - 1));
    }

    /// <summary>
    /// What one session of a kind burns when nothing of it was logged: (MET - 1) x body weight x hours, with a usual length.
    /// </summary>
    public static double MetKcalPerSession(ActivityKind kind, double weightKg) =>
        (EnergyBurn.Met(kind) - 1) * weightKg * UsualMinutes(kind) / 60;

    private static double UsualMinutes(ActivityKind kind) => kind switch
    {
        ActivityKind.Strength => 60,
        ActivityKind.Running => 40,
        ActivityKind.Walking => 45,
        ActivityKind.Hiking => 120,
        ActivityKind.Cycling => 60,
        ActivityKind.Swimming => 40,
        ActivityKind.Rowing => 30,
        ActivityKind.Elliptical => 40,
        _ => 45,
    };
}

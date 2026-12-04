namespace Bloom.Domain.Health;

/// <summary>
/// Which source wins when several report the same day. Pure and static so it is easy to test and to change.
/// Order (best first): Manual, Garmin, Polar, Oura, Whoop, GoogleHealth, HealthConnect, Fitbit, AppleHealth, Ingest, FileImport.
/// Reasoning: what the user typed in beats everything; device-native sources measure the data themselves, so they
/// beat aggregators (Google Health, Health Connect, Apple Health) that merely relay and may mix several devices;
/// generic ingest and file imports are the least specific and come last.
/// </summary>
public static class HealthSourcePriority
{
    private static readonly HealthDataSource[] Order =
    [
        HealthDataSource.Manual,
        HealthDataSource.Garmin,
        HealthDataSource.Polar,
        HealthDataSource.Oura,
        HealthDataSource.Whoop,
        HealthDataSource.GoogleHealth,
        HealthDataSource.HealthConnect,
        HealthDataSource.Fitbit,
        HealthDataSource.AppleHealth,
        HealthDataSource.Ingest,
        HealthDataSource.FileImport,
    ];

    /// <summary>The default ordering, highest priority first.</summary>
    public static IReadOnlyList<HealthDataSource> Default => Order;

    /// <summary>Position in the ordering; lower wins. Sources missing from the list rank last.</summary>
    public static int Rank(HealthDataSource source)
    {
        var i = Array.IndexOf(Order, source);
        return i < 0 ? int.MaxValue : i;
    }

    /// <summary>
    /// One record per date, taken from the highest-priority source that has that date, ordered by date.
    /// Several records from the same winning source on one date: the most recently updated one.
    /// </summary>
    public static IReadOnlyList<T> PreferredPerDay<T>(IEnumerable<T> records) where T : IHealthRecord =>
        [.. records
            .GroupBy(r => r.Date)
            .OrderBy(g => g.Key)
            .Select(g => g.OrderBy(r => Rank(r.Source)).ThenByDescending(r => r.UpdatedAt).First())];

    /// <summary>
    /// Sleep per wake date from the highest-priority source that has that date, ordered by date.
    /// Keeps all of that source's sessions for the date (night plus naps), ordered by start; never mixes sources,
    /// because their stage breakdowns and scores are not comparable.
    /// </summary>
    public static IReadOnlyList<SleepSession> PreferredSleepPerDay(IEnumerable<SleepSession> sessions) =>
        [.. sessions
            .GroupBy(s => s.Date)
            .OrderBy(g => g.Key)
            .SelectMany(g =>
            {
                var winner = g.Min(s => Rank(s.Source));
                return g.Where(s => Rank(s.Source) == winner).OrderBy(s => s.StartUtc);
            })];
}

using Xunit.Abstractions;

namespace UnitTests.Application.Insights;

/// <summary>
/// The spike behind #252: can hours awake before a session be told apart from the time of day of the session? Simulated
/// people with a wake time that varies like real ones; the decision (no time-awake insight) is on /methods#insights-awake.
/// It stays above 0.7 as long as the wake time varies clearly less than the time of the session. Someone whose sessions are
/// as steady as their wake time (both about an hour) gets about 0.6: there the predictor could be told apart, which is why
/// the check on real data (one's own) is still open.
/// </summary>
public sealed class HoursAwakeSpikeTests(ITestOutputHelper output)
{
    private const double MostThatAddsSomethingNew = 0.7;

    private static double Correlation(double[] a, double[] b)
    {
        var (ma, mb) = (a.Average(), b.Average());
        var cov = a.Zip(b, (x, y) => (x - ma) * (y - mb)).Sum();
        return cov / Math.Sqrt(a.Sum(x => (x - ma) * (x - ma)) * b.Sum(y => (y - mb) * (y - mb)));
    }

    /// <param name="wakeSd">Hours of spread in the wake time (a regular sleeper 0.5, an irregular one 1.5).</param>
    /// <param name="sessionSd">Hours of spread in the session time; session times follow a habit, partly the wake time.</param>
    [Theory]
    [InlineData(0.5, 2.0)]
    [InlineData(0.75, 2.0)]
    [InlineData(1.0, 2.0)]
    [InlineData(0.75, 1.0)]
    [InlineData(1.5, 3.0)]
    public void Hours_awake_goes_along_with_the_time_of_the_session_far_above_the_limit(double wakeSd, double sessionSd)
    {
        var random = new Random(252);
        double Normal() => Math.Sqrt(-2 * Math.Log(1 - random.NextDouble())) * Math.Cos(2 * Math.PI * random.NextDouble());
        const int sessions = 2000;
        var wake = Enumerable.Range(0, sessions).Select(_ => 7 + wakeSd * Normal()).ToArray();
        // Someone who wakes later also trains later, a little.
        var session = wake.Select(w => 17.5 + 0.3 * (w - 7) + sessionSd * Normal()).ToArray();
        var awake = session.Zip(wake, (s, w) => s - w).ToArray();

        var correlation = Correlation(awake, session);
        output.WriteLine($"wake SD {wakeSd} h, session SD {sessionSd} h: correlation {correlation:0.00}");

        Assert.True(correlation > MostThatAddsSomethingNew, $"{correlation:0.00}");
    }
}

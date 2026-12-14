using Bloom.Infrastructure.Strava;

namespace UnitTests.Infrastructure.Strava;

public sealed class StravaSportTypesTests
{
    [Theory]
    [InlineData("Run", "running")]
    [InlineData("TrailRun", "running")]
    [InlineData("GravelRide", "cycling")]
    [InlineData("Handcycle", "cycling")]
    [InlineData("Hike", "walking")]
    [InlineData("Swim", "swimming")]
    [InlineData("WeightTraining", "strength")]
    [InlineData("Yoga", "other")]
    public void Each_sport_type_has_a_kind_for_the_inbox_rules(string sportType, string category) =>
        Assert.Equal(category, StravaSportTypes.Category(sportType));
}

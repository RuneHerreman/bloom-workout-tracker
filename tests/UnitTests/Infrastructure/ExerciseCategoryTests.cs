using Bloom.Infrastructure.GoogleHealth;
using Bloom.Infrastructure.IntervalsIcu;
using Bloom.Infrastructure.Strava;

namespace UnitTests.Infrastructure;

/// <summary>The category behind an imported exercise (#392): only when the source leaves no doubt.</summary>
public sealed class ExerciseCategoryTests
{
    [Theory]
    [InlineData("Road Cycling", "cycling")]
    [InlineData("Outdoor Run", "running")]
    [InlineData("Walking", "walking")]
    [InlineData("Snowshoeing", "other")]
    [InlineData("Swimming", "swimming")]
    [InlineData("Back Squat", null)]
    public void Strava(string exercise, string? category) => Assert.Equal(category, StravaSportTypes.CategoryOfExercise(exercise));

    [Theory]
    [InlineData("Road Cycling", "cycling")]
    [InlineData("Swimming", "swimming")]
    [InlineData("Snowshoeing", "walking")]
    [InlineData("Back Squat", null)]
    public void Google(string exercise, string? category) => Assert.Equal(category, new GoogleHealthActivitySource(null!, null!).CategoryOf(exercise));

    [Theory]
    [InlineData("Road Cycling", "cycling")]
    [InlineData("Walking", "walking")]
    [InlineData("Weight Training", "strength")]
    [InlineData("Bench Press", null)]
    public void Intervals_icu(string exercise, string? category) => Assert.Equal(category, new IntervalsIcuActivitySource(null!, null!, null!).CategoryOf(exercise));
}

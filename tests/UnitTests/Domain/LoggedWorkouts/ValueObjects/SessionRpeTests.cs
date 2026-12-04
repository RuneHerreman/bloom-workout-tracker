using Bloom.Domain.LoggedWorkouts.ValueObjects;

namespace UnitTests.Domain.LoggedWorkouts.ValueObjects;

public sealed class SessionRpeTests
{
    [Theory]
    [InlineData(0)]
    [InlineData(5)]
    [InlineData(10)]
    public void Create_WithValueInRange_ShouldSetValue(int value)
    {
        Assert.Equal(value, SessionRpe.Create(value).Value);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(11)]
    public void Create_WithValueOutOfRange_ShouldThrow(int value)
    {
        Assert.Throws<ArgumentException>(() => SessionRpe.Create(value));
    }
}

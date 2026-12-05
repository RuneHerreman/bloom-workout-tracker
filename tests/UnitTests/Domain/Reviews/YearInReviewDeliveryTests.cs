using Bloom.Domain.Reviews;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.Reviews;

public sealed class YearInReviewDeliveryTests
{
    [Fact]
    public void A_delivery_remembers_who_got_which_year_and_when()
    {
        var user = EntityId.New<UserId>();
        var at = new DateTime(2027, 1, 1, 0, 5, 0, DateTimeKind.Utc);

        var delivery = YearInReviewDelivery.Create(user, 2026, at);

        Assert.Equal((user, 2026, at), (delivery.UserId, delivery.Year, delivery.SentAt));
    }

    [Theory]
    [InlineData(1999)]
    [InlineData(2101)]
    public void A_year_outside_the_supported_range_is_refused(int year) =>
        Assert.ThrowsAny<ArgumentException>(() => YearInReviewDelivery.Create(EntityId.New<UserId>(), year, DateTime.UtcNow));
}

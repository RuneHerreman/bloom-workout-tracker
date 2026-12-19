using Bloom.Application.Body;
using Bloom.Domain.Body;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Body;

/// <summary>#327: how far a weight change must go to beat the day-to-day wobble.</summary>
public sealed class GetWeightNoiseTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 10);

    private async Task<GetWeightNoiseOutput> Run(int weighIns, bool insights = true)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        if (!insights) user.UpdatePreferences(new PreferenceChanges { Insights = false });
        await UserRepository.Save(user);
        for (var i = 0; i < weighIns; i++)
            await BodyMeasurementRepository.Save(BodyMeasurement.Create(user.Id, Today.AddDays(-i * 3), i % 2 == 0 ? 80.5m : 79.5m, null, BodyMeasurementSource.Manual));
        return await new GetWeightNoise(UnitOfWork, StubCurrentUser.With(user.Id)).Execute(new GetWeightNoiseInput(Today));
    }

    [Fact]
    public async Task Enough_weigh_ins_give_a_threshold_of_about_2_8_times_the_wobble() =>
        Assert.InRange((await Run(12)).ThresholdKg!.Value, 1.3, 1.6);

    [Fact]
    public async Task Fewer_than_eight_weigh_ins_give_no_threshold() => Assert.Null((await Run(7)).ThresholdKg);

    [Fact]
    public async Task With_insights_off_nothing_is_worked_out() => Assert.Null((await Run(12, insights: false)).ThresholdKg);
}

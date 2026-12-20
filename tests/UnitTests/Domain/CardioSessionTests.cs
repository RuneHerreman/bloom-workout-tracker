using Bloom.Domain.CardioSessions;
using Bloom.Domain.CardioSessions.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain;

public class CardioSessionTests
{
    private static CardioStep Step(StepKind kind, StepEnd end, int amount, TargetKind target = TargetKind.None, int? value = null) =>
        CardioStep.Create(kind, end, amount, target, value);

    private static CardioSession Intervals(CardioSport sport = CardioSport.Run) => CardioSession.Create(
        Guid.NewGuid(), EntityId.New<UserId>(), "4 x 1 km", sport, null,
    [
        CardioBlock.Create(1, [Step(StepKind.WarmUp, StepEnd.Time, 600, TargetKind.HeartRateZone, 2)]),
        CardioBlock.Create(4,
        [
            Step(StepKind.Work, StepEnd.Distance, 1000, TargetKind.Pace, 245),
            Step(StepKind.Recovery, StepEnd.Time, 120),
        ]),
        CardioBlock.Create(1, [Step(StepKind.CoolDown, StepEnd.Time, 600)]),
    ]);

    [Fact]
    public void Totals_UnrollRepeats_AndUseTheTargetPaceThenTheRecentPace()
    {
        var s = Intervals();
        Assert.Equal(600 + 4 * (245 + 120) + 600, s.TotalSeconds(360));
        // 10:00 and 2:00 at 6:00/km add 1667 m and 333 m; the work steps are 1000 m each.
        Assert.Equal(8667, s.TotalMeters(360));
    }

    [Fact]
    public void WithoutAnyPace_DistanceStepsAddNoTime_AndTimeStepsNoDistance()
    {
        var s = Intervals();
        Assert.Equal(600 + 4 * 120 + 600 + 4 * 245, s.TotalSeconds(null));
        Assert.Equal(4000, s.TotalMeters(null));
    }

    [Fact]
    public void ASwimsPace_IsPer100Metres()
    {
        var s = CardioSession.Create(Guid.NewGuid(), EntityId.New<UserId>(), "Laps", CardioSport.Swim, null,
            [CardioBlock.Create(1, [Step(StepKind.Work, StepEnd.Distance, 400, TargetKind.Pace, 100)])]);
        Assert.Equal(400, s.TotalSeconds(null));
    }

    [Fact]
    public void ChangingASession_ReplacesItsBlocks()
    {
        var s = Intervals();
        s.Change(" Easy ", CardioSport.Ride, new DateOnly(2027, 1, 5), [CardioBlock.Create(1, [Step(StepKind.Work, StepEnd.Time, 3600)])]);
        Assert.Equal("Easy", s.Name);
        Assert.Equal(CardioSport.Ride, s.Sport);
        Assert.Single(s.Blocks);
    }

    [Fact]
    public void ASessionNeedsANameAndBlocks()
    {
        var block = CardioBlock.Create(1, [Step(StepKind.Work, StepEnd.Time, 60)]);
        Assert.Throws<ArgumentException>(() => CardioSession.Create(Guid.NewGuid(), EntityId.New<UserId>(), " ", CardioSport.Run, null, [block]));
        Assert.Throws<ArgumentException>(() => CardioSession.Create(Guid.NewGuid(), EntityId.New<UserId>(), "Run", CardioSport.Run, null, []));
    }

    [Theory]
    [InlineData(TargetKind.Pace, 10)]
    [InlineData(TargetKind.Pace, null)]
    [InlineData(TargetKind.HeartRateZone, 0)]
    [InlineData(TargetKind.HeartRateZone, 6)]
    public void ATargetNeedsAValueInRange(TargetKind target, int? value) =>
        Assert.Throws<ArgumentException>(() => Step(StepKind.Work, StepEnd.Time, 60, target, value));

    [Fact]
    public void ABlock_RepeatsOneToFiftyTimes()
    {
        var step = Step(StepKind.Work, StepEnd.Time, 60);
        Assert.Throws<ArgumentException>(() => CardioBlock.Create(0, [step]));
        Assert.Throws<ArgumentException>(() => CardioBlock.Create(51, [step]));
        Assert.Throws<ArgumentException>(() => CardioBlock.Create(2, []));
    }
}

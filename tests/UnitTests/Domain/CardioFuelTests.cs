using Bloom.Domain.CardioFueling;
using Bloom.Domain.CardioFueling.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain;

public class CardioFuelTests
{
    private static CardioFuel New() => CardioFuel.Create(EntityId.New<UserId>());

    private static Race Race(Guid id, string name, FuelSport sport = FuelSport.Running, int? swim = null, int? bike = null) =>
        Bloom.Domain.CardioFueling.ValueObjects.Race.Create(id, name, new DateOnly(2027, 4, 11), new TimeOnly(9, 0), sport, 21.1m, 120, swim, bike);

    [Fact]
    public void SavingARaceAgain_ReplacesIt()
    {
        var fuel = New();
        var id = Guid.NewGuid();
        fuel.SaveRace(Race(id, "Half"));
        fuel.SaveRace(Race(id, "Ghent half"));
        Assert.Equal("Ghent half", Assert.Single(fuel.Races).Name);
    }

    [Fact]
    public void ATriathlon_NeedsItsLegs() =>
        Assert.Throws<ArgumentException>(() => Race(Guid.NewGuid(), "Tri", FuelSport.Triathlon, swim: 40, bike: 80));

    [Fact]
    public void ATriathlon_CountsItsTransitions() =>
        Assert.Throws<ArgumentException>(() => Bloom.Domain.CardioFueling.ValueObjects.Race.Create(
            Guid.NewGuid(), "Tri", new DateOnly(2027, 4, 11), new TimeOnly(9, 0), FuelSport.Triathlon, null, 120, 30, 80, 6, 4));

    [Fact]
    public void AResult_HasLegsThatFitInIt()
    {
        Assert.Throws<ArgumentException>(() => RaceResult.Create(3600, runSeconds: 3601));
        Assert.Throws<ArgumentException>(() => RaceResult.Create(3600, feel: 6));
        Assert.Equal(3500, RaceResult.Create(3600, runSeconds: 3500).RunSeconds);
    }

    [Fact]
    public void ACourse_HasAStartAndAFinish() =>
        Assert.Throws<ArgumentException>(() => RaceCourse.Create(10_000, [12]));

    [Theory]
    [InlineData(29)]
    [InlineData(91)]
    public void TheLimit_StaysBetween30And90(int grams) =>
        Assert.Throws<ArgumentException>(() => New().SetLimit(grams, DateTime.UtcNow));
}

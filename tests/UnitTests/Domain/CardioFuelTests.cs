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

    [Theory]
    [InlineData(29)]
    [InlineData(91)]
    public void TheLimit_StaysBetween30And90(int grams) =>
        Assert.Throws<ArgumentException>(() => New().SetLimit(grams, DateTime.UtcNow));
}

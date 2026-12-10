using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Shared;
using Bloom.Domain.Users;

namespace UnitTests.Domain.Nutrition;

/// <summary>Barcodes (nutrients step 5): one form per product however it was scanned, and the check digit verified.</summary>
public sealed class BarcodeTests
{
    [Theory]
    [InlineData("5449000000996", "05449000000996", "5449000000996")]   // EAN-13
    [InlineData(" 54490000 ", "00000054490000", "54490000")]           // EAN-8, trimmed
    [InlineData("036000291452", "00036000291452", "0036000291452")]    // UPC-A shows as its EAN-13
    [InlineData("05449000000996", "05449000000996", "5449000000996")]  // GTIN-14 of the same product
    [InlineData("123456", "123456", "123456")]                         // a store's own code, no check digit
    public void TryCreate_ShouldNormalizeToGtin14(string typed, string code, string display)
    {
        Assert.True(Barcode.TryCreate(typed, out var barcode));
        Assert.Equal(code, barcode.Code);
        Assert.Equal(display, barcode.Display);
    }

    [Theory]
    [InlineData("5449000000997")]   // wrong check digit
    [InlineData("12345")]           // too short
    [InlineData("1234567890")]      // 10 digits is no barcode
    [InlineData("54490000a")]
    [InlineData("")]
    [InlineData(null)]
    public void TryCreate_ShouldRefuseWhatIsNoBarcode(string? typed)
    {
        Assert.False(Barcode.TryCreate(typed, out _));
        if (typed is not null) Assert.Throws<ArgumentException>(() => Barcode.Create(typed));
    }

    [Fact]
    public void Food_ShouldKeepEachBarcodeOnce_AndAtMostTen()
    {
        var food = Food.Create(EntityId.New<UserId>(), "Cola", null, Nutrients.Create(0, 0, 0, 0));
        food.SetBarcodes([Barcode.Create("5449000000996"), Barcode.Create("05449000000996"), Barcode.Create("54490000")]);

        Assert.Equal(["5449000000996", "54490000"], food.Barcodes.Select(b => b.Display));

        food.RemoveBarcode(Barcode.Create("54490000"));
        Assert.Single(food.Barcodes);

        var eleven = Enumerable.Range(100000, 11).Select(i => Barcode.Create(i.ToString(System.Globalization.CultureInfo.InvariantCulture)));
        Assert.ThrowsAny<Exception>(() => food.SetBarcodes(eleven));
    }
}

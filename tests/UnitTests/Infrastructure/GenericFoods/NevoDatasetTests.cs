using Bloom.Domain.Nutrition;
using Bloom.Infrastructure.GenericFoods;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>Reading the Dutch NEVO-online 2025/9.0 table and matching its names. Fixtures/nevo-sample.csv holds a few real rows.</summary>
public sealed class NevoDatasetTests
{
    private static List<GenericFood> Sample()
    {
        using var csv = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "Fixtures", "nevo-sample.csv"));
        return [.. NevoDataset.Read(csv)];
    }

    [Fact]
    public void Reads_a_food_with_both_names_its_synonyms_and_decimal_commas()
    {
        var food = Sample().Single(f => f.Id == "nevo:14");

        Assert.Equal(("NEVO", "Cauliflower raw", "Bloemkool rauw"), (food.Dataset, food.Name, food.LocalName));
        Assert.Equal("Kool bloemkool rauw|Bloemkool rauw", food.Synonyms);
        Assert.Equal((25m, 1.9m, 3m, 0.2m, 2.2m), (food.Kcal!.Value, food.ProteinG!.Value, food.CarbsG!.Value, food.FatG!.Value, food.FibreG!.Value));
        Assert.All(Sample().SelectMany(f => f.Other.Keys), key => Assert.True(NutrientCatalog.IsOther(key), key));
    }

    [Fact]
    public void A_food_given_per_100_ml_is_left_out() =>
        Assert.DoesNotContain(Sample(), f => f.Id == "nevo:1067");

    [Theory]
    [InlineData("Kool bloem- rauw", "Bloemkool rauw")]
    [InlineData("Ei kippen- gekookt gem", "Kippenei gekookt gemiddeld")]
    [InlineData("Appel z schil gem", "Appel zonder schil gemiddeld")]
    [InlineData("Melk karne- m vruchten", "Karnemelk met vruchten")]
    [InlineData("Kwark vruchten-/vanille- magere", "Kwark vruchten-/vanille- magere")]
    public void A_name_is_written_as_people_say_it(string nevo, string expected) =>
        Assert.Equal(expected, NevoDataset.DutchName(nevo));

    [Theory]
    [InlineData("bananen", "banaan")]
    [InlineData("druiven", "druif")]
    [InlineData("aardappelen", "aardappel")]
    [InlineData("rode", "rood")]
    [InlineData("eieren", "ei")]
    public void The_forms_of_a_word_are_one(string one, string other) =>
        Assert.Equal(DutchNames.Stem(one), DutchNames.Stem(other));

    [Theory]
    [InlineData("banaan", "bonen")]
    [InlineData("kip", "kaas")]
    public void Other_words_stay_apart(string one, string other) =>
        Assert.NotEqual(DutchNames.Stem(one), DutchNames.Stem(other));

    [Theory]
    [InlineData("rijst", true, "Rijst witte gekookt", "Rijst witte rauw", "Rijst witte onbereid")]
    [InlineData("eieren", true, "Ei kippenei gekookt gem", "Ei kippenei rauw gem", "Ei kippenei scharrel gekookt")]
    [InlineData("melk", false, "Melk halfvolle", "Melk rauwe", "Melk chocolade-")]
    [InlineData("kaas", false, "Kaas Goudse 48+ gem", "Kaas 20+", "Kaas 30+ gem", "Kaas Goudse 48+ oud")]
    [InlineData("dadels", false, "Dadels gedroogd", "Dadels vers")]
    [InlineData("broccoli", false, "Broccoli rauw", "Broccoli diepvries gekookt")]
    public void The_plain_food_as_it_is_eaten_comes_first(string typed, bool eatenCooked, params string[] names) =>
        Assert.Equal(names[0], names.Reverse().OrderBy(n => Rank(n, typed, eatenCooked)).First());

    [Fact]
    public void Only_a_food_that_leads_with_the_words_matches_and_half_a_word_is_not_plain()
    {
        Assert.Null(Rank("Taart met banaan", "banaan", false));
        Assert.Null(Rank("Borrelnoten", "noten", false));
        Assert.True(Rank("Bananen", "banaan", false)!.Value.Plain);
        Assert.False(Rank("Kipfilet rauw", "kipfil", true)!.Value.Plain);
        Assert.False(Rank("Worst metworst", "worst", false)!.Value.Plain);
        Assert.False(Rank("Room zure", "room", false)!.Value.Plain);
    }

    private static DutchRank? Rank(string name, string typed, bool eatenCooked) =>
        DutchNames.Rank(new DutchFood("nevo:1", name, [name]), typed, eatenCooked);
}

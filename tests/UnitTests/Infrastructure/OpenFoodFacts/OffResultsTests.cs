using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.OpenFoodFacts;

namespace UnitTests.Infrastructure.OpenFoodFacts;

/// <summary>Open Food Facts results: one record per product, local ones first (#151).</summary>
public sealed class OffResultsTests
{
    private static OffHit Hit(string code, string name, string? brand, decimal? kcal, string? country = "belgium", int scans = 0) =>
        new(new FoodCandidate(code, name, brand, new FoodCandidateNutrients(kcal, 0, 0, Math.Min(kcal ?? 0, 900) / 9, null), null),
            brand is null ? [] : [brand], [name], country is null ? [] : [$"en:{country}"], scans);

    private static IEnumerable<string> Best(string query, params OffHit[] hits) =>
        OffResults.Best(query, hits, ["en:belgium"]).Select(f => f.ExternalId);

    [Fact]
    public void Of_a_products_records_the_complete_local_most_scanned_one_stays()
    {
        Assert.Equal(["4"], Best("kipfilet",
            Hit("1", "Kipfilet", "Albert Heijn", null, scans: 99),
            Hit("2", "Kipfilet", "Albert Heijn", 125, "netherlands", scans: 50),
            Hit("3", "Kipfilet", "Albert Heijn", 126, scans: 1),
            Hit("4", "Kipfilet", "Albert Heijn", 110, scans: 5),
            Hit("5", "Kipfilet", "Albert Heijn", 5400, scans: 80)));
    }

    [Fact]
    public void A_record_whose_calories_contradict_its_macros_is_left_out()
    {
        var typo = Hit("1", "Nutella mignature", "Nutella", 4) with
        {
            Food = new FoodCandidate("1", "Nutella mignature", "Nutella", new FoodCandidateNutrients(4, 0, 75, 12, 2), null),
        };

        Assert.Equal(["2"], Best("nutella", typo, Hit("2", "Nutella", "Ferrero", 539)));
    }

    [Fact]
    public void A_record_without_a_brand_gives_way_to_every_branded_one()
    {
        Assert.Equal(["2", "3"], Best("volle melk",
            Hit("1", "Volle melk", null, 64, scans: 10), Hit("2", "Volle melk", "Delhaize", 64), Hit("3", "Volle melk", "Campina", 65)));
    }

    [Fact]
    public void A_complete_record_without_a_brand_isnt_lost_to_an_incomplete_branded_one()
    {
        Assert.Contains("1", Best("volle melk", Hit("1", "Volle melk", null, 64), Hit("2", "Volle melk", "Delhaize", null)));
    }

    [Fact]
    public void Flavours_and_brands_stay_apart()
    {
        Assert.Equal(["1", "2", "3"], Best("skyr",
            Hit("1", "Skyr", "Danone", 60), Hit("2", "Skyr vanille", "Danone", 80), Hit("3", "Skyr", "Arla", 60)));
    }

    [Fact]
    public void Products_only_sold_outside_europe_come_after_equally_good_matches()
    {
        Assert.Equal(["2", "3", "1"], Best("yoghurt",
            Hit("1", "Yoghurt", "Chobani", 60, "united-states"), Hit("2", "Yoghurt", "Boni", 60), Hit("3", "Yoghurt", "Noname", 60, null)));
    }

    [Fact]
    public void A_country_you_picked_outside_europe_isnt_elsewhere()
    {
        var hits = new[] { Hit("1", "Yoghurt", "Chobani", 60, "united-states"), Hit("2", "Yoghurt", "Boni", 60) };

        Assert.Equal(["1", "2"], OffResults.Best("yoghurt", hits, ["en:belgium", "en:united-states"]).Select(f => f.ExternalId));
    }

    [Fact]
    public void But_before_european_ones_that_only_look_like_what_was_typed_and_never_disappear()
    {
        Assert.Equal(["2", "1"], Best("reeses", Hit("1", "Cheese", "Boni", 60), Hit("2", "Reeses", "Hershey", 500, "united-states")));
    }
}

using System.Net;
using System.Text;
using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.OpenFoodFacts;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace IntegrationTests;

/// <summary>
/// The Open Food Facts adapter (#108) against responses recorded from the real API (Fixtures/OpenFoodFacts, trimmed
/// to the fields Bloom reads). No live calls: a fake handler answers every request.
/// </summary>
public class OpenFoodFactsClientTests
{
    private static string Fixture(string name) =>
        File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "OpenFoodFacts", name));

    private sealed class FakeOpenFoodFacts(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> answer) : HttpMessageHandler
    {
        public List<HttpRequestMessage> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Requests.Add(request);
            return answer(request, ct);
        }
    }

    private static HttpResponseMessage Json(string body, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private static (OpenFoodFactsClient Client, FakeOpenFoodFacts Handler) Client(
        Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> answer, bool enabled = true, int timeoutMs = 2000)
    {
        var options = new OpenFoodFactsOptions { Enabled = enabled };
        var handler = new FakeOpenFoodFacts(answer);
        var http = new HttpClient(handler) { Timeout = TimeSpan.FromMilliseconds(timeoutMs) };
        http.DefaultRequestHeaders.UserAgent.ParseAdd(options.UserAgent);
        return (new OpenFoodFactsClient(http, Options.Create(options), NullLogger<OpenFoodFactsClient>.Instance), handler);
    }

    private static (OpenFoodFactsClient Client, FakeOpenFoodFacts Handler) Serving(string fixture, HttpStatusCode status = HttpStatusCode.OK) =>
        Client((_, _) => Task.FromResult(Json(Fixture(fixture), status)));

    [Fact]
    public async Task Vitamins_and_minerals_arrive_in_the_catalogs_units_and_nonsense_is_left_out()
    {
        var product = await Serving("product-fortified-cereal.json").Client.ByBarcode("5400000000017");

        Assert.Equal(new Dictionary<string, decimal>
        {
            ["sugars"] = 8m,
            ["saturated"] = 0.2m,
            ["sodium"] = 452m,          // from salt 1.13 g
            ["b1_thiamine"] = 0.91m,    // g → mg
            ["vitamin_d"] = 4.2m,       // g → µg
            ["b12_cobalamin"] = 2.1m,   // sent as text
            ["iron"] = 8m,
            // calcium 450 g per 100 g (a unit typed wrong) and caffeine −1 are not plausible: left out
        }, product!.Per100G.Other);
    }

    [Fact]
    public async Task A_known_barcode_comes_back_with_its_values_per_100_g()
    {
        var (client, handler) = Serving("product-nutella.json");

        var product = await client.ByBarcode("3017620422003");

        Assert.NotNull(product);
        Assert.Equal("3017620422003", product.ExternalId);
        Assert.Equal("Nutella", product.Name);
        Assert.Equal("Ferrero", product.Brand);
        var n = product.Per100G;
        Assert.Equal((539m, 6.3m, 57.5m, 30.9m, 0m), (n.Kcal, n.ProteinG, n.CarbsG, n.FatG, n.FibreG));
        Assert.Equal(new Dictionary<string, decimal> { ["sugars"] = 56.3m, ["sodium"] = 42.8m }, n.Other); // salt 0.107 g ÷ 2.5
        Assert.Null(product.ServingGrams);

        var request = Assert.Single(handler.Requests);
        Assert.Equal("/api/v2/product/3017620422003", request.RequestUri!.AbsolutePath);
        Assert.Contains("fields=", request.RequestUri.Query, StringComparison.Ordinal);
        Assert.Equal("Bloom/1.0 (self-hosted health tracker)", request.Headers.UserAgent.ToString());
    }

    [Fact]
    public async Task A_product_with_a_serving_size_brings_its_grams()
    {
        var (client, _) = Serving("product-mars.json");

        var product = await client.ByBarcode("5000159407236");

        Assert.Equal([new FoodCandidatePortion("1 serving", 100m)], product!.Portions);
        Assert.Equal(450m, product.Per100G.Kcal);
    }

    [Fact]
    public async Task An_unknown_barcode_is_null_whether_it_is_status_0_or_a_404()
    {
        Assert.Null(await Serving("product-not-found.json").Client.ByBarcode("00000000"));
        Assert.Null(await Serving("product-not-found.json", HttpStatusCode.NotFound).Client.ByBarcode("00000000"));
    }

    [Fact]
    public async Task A_product_without_energy_keeps_kcal_empty_instead_of_guessing()
    {
        var (client, _) = Serving("product-without-energy.json");

        var product = await client.ByBarcode("6111246721261");

        Assert.Null(product!.Per100G.Kcal);
        Assert.Equal(7.3m, product.Per100G.ProteinG);
    }

    [Fact]
    public async Task Kilojoules_only_are_turned_into_kcal()
    {
        var (client, _) = Client((_, _) => Task.FromResult(Json("""
            {"status":1,"product":{"code":"12345678","product_name":"Oats","nutriments":
              {"energy_100g":"1569","proteins_100g":"13,5","carbohydrates_100g":58.7,"fat_100g":7}}}
            """)));

        var product = await client.ByBarcode("12345678");

        Assert.Equal(new FoodCandidateNutrients(375m, 13.5m, 58.7m, 7m, null), product!.Per100G);
    }

    [Fact]
    public async Task A_search_puts_the_picked_country_and_its_neighbours_first()
    {
        var (client, handler) = Serving("search-skyr.json");

        await client.Search("skyr", 5, ["en:france"]);
        await client.Search("skyr", 5, ["en:atlantis\" OR code:1"]);

        var picked = Uri.UnescapeDataString(handler.Requests[0].RequestUri!.Query);
        Assert.Contains("countries:\"en:france\"^4", picked);
        Assert.Contains("countries:\"en:spain\"", picked);
        // Belgium is a neighbour of France, so it may appear, but not as the home country.
        Assert.DoesNotContain("countries:\"en:belgium\"^4", picked);
        // A tag that isn't on the list falls back to the server's region.
        Assert.Contains("countries:\"en:belgium\"^4", Uri.UnescapeDataString(handler.Requests[1].RequestUri!.Query));
    }

    [Fact]
    public async Task A_search_returns_the_products_with_their_values()
    {
        var (client, handler) = Serving("search-skyr.json");

        var found = (await client.Search("skyr", 5)).Found;

        Assert.Equal(5, found.Count);
        Assert.Equal(new FoodCandidate("5400119538442", "SKYR", "DELHAIZE",
            new FoodCandidateNutrients(62m, 11m, 4m, 0.5m, 0.5m, new Dictionary<string, decimal> { ["sugars"] = 4m, ["sodium"] = 80m }), null), found[0]);   // a serving of 100 g with no serving text is a copy of "per 100 g"
        // Long decimals are rounded (macros to one decimal, the others to two); a product without serving has none.
        Assert.Equal(new FoodCandidateNutrients(62.9m, 12m, 4.6m, 0m, 0m, new Dictionary<string, decimal> { ["sugars"] = 2.29m }), found[1].Per100G);
        Assert.Null(found[1].ServingGrams);
        Assert.Equal("Western Family", found[1].Brand);   // the tag "xx:western-family", readable
        Assert.Equal(3.7m, found[4].Per100G.CarbsG);

        // Search-a-licious, not the legacy /cgi/search.pl (rate limited to ~10 requests a minute, 503 beyond).
        var uri = handler.Requests.Single().RequestUri!;
        Assert.Equal("search.openfoodfacts.org", uri.Host);
        Assert.Equal("/search", uri.AbsolutePath);
        var query = Uri.UnescapeDataString(uri.Query);
        Assert.Contains("q=(((skyr) OR brands:\"xx:skyr\")^4 OR ((skyr~1) OR brands:\"xx:skyr\"~1)) AND (countries:\"en:belgium\"^4 OR ", query, StringComparison.Ordinal);
        Assert.Contains("langs=en,nl,fr,de", query, StringComparison.Ordinal);
        Assert.Contains("page_size=15", uri.Query, StringComparison.Ordinal);
    }

    [Fact]
    public void A_brand_typed_with_the_name_is_searched_as_the_brand_too()
    {
        // Brands are tags in Search-a-licious, so "skyr albert heijn" as plain text found nothing.
        var q = OpenFoodFactsClient.SearchQuery("Skyr Albert Heijn");

        Assert.StartsWith("((skyr albert heijn) OR ", q, StringComparison.Ordinal);
        Assert.Contains("((skyr) AND brands:\"xx:albert-heijn\")", q, StringComparison.Ordinal);
        Assert.Contains("((albert heijn) AND brands:\"xx:skyr\")", q, StringComparison.Ordinal);
        Assert.Contains("brands:\"xx:cote-d-or\"", OpenFoodFactsClient.SearchQuery("Côte d'Or"), StringComparison.Ordinal);
    }

    [Fact]
    public void Typos_are_forgiven_after_what_was_typed_exactly()
    {
        // "skur labert heijn" finds Albert Heijn's skyr; the exact query is boosted so a right spelling still comes first.
        var q = OpenFoodFactsClient.SearchQuery("skur labert heijn");

        Assert.StartsWith("((skur labert heijn) OR ", q, StringComparison.Ordinal);
        Assert.Contains(")^4 OR (", q, StringComparison.Ordinal);
        Assert.Contains("((skur~1) AND brands:\"xx:labert-heijn\"~2)", q, StringComparison.Ordinal);
        Assert.Equal("", OpenFoodFactsClient.Fuzz("ah"));
        Assert.Equal("~1", OpenFoodFactsClient.Fuzz("skur"));
        Assert.Equal("~2", OpenFoodFactsClient.Fuzz("chocolate"));
    }

    [Fact]
    public void Nothing_typed_changes_the_query_syntax()
    {
        Assert.Equal("((skyr) OR brands:\"xx:skyr\")^4 OR ((skyr~1) OR brands:\"xx:skyr\"~1)", OpenFoodFactsClient.SearchQuery("skyr\" )*"));
        Assert.Equal("", OpenFoodFactsClient.SearchQuery("  :() \" "));
    }

    [Fact]
    public void Products_sold_in_the_home_country_score_higher_and_nothing_is_left_out()
    {
        Assert.Equal("(skyr) AND (countries:\"en:belgium\"^4 OR (countries:\"en:france\" OR countries:\"en:netherlands\") OR code:*)",
            OpenFoodFactsClient.NearFirst("skyr", ["en:belgium"], ["en:france", "en:netherlands"]));
        // No preference, or one that isn't a country tag: the search as it was.
        Assert.Equal("skyr", OpenFoodFactsClient.NearFirst("skyr", [""], ["\" OR code:1"]));
    }

    [Fact]
    public void Several_home_countries_weigh_the_same_and_a_product_sold_in_two_counts_once()
    {
        // A plain tag scores by its rarity: Belgian products would always beat Spanish ones. A wildcard has a fixed score.
        Assert.Equal("(skyr) AND (countries:en\\:belgium*^20 OR (countries:en\\:spain*^20 AND NOT countries:en\\:belgium*) OR (countries:\"en:france\") OR code:*)",
            OpenFoodFactsClient.NearFirst("skyr", ["en:belgium", "en:spain"], ["en:france"]));
    }

    [Fact]
    public async Task The_countries_picked_replace_the_servers_and_their_neighbours_come_next()
    {
        var (client, handler) = Client((_, _) => Task.FromResult(Json("""{"hits":[]}""")));

        await client.Search("skyr", 5, ["en:spain", "en:portugal", "en:atlantis"]);

        var query = Uri.UnescapeDataString(handler.Requests.Single().RequestUri!.Query);
        Assert.Contains("(countries:en\\:portugal*^20 OR (countries:en\\:spain*^20 AND NOT countries:en\\:portugal*) OR (countries:\"en:france\" OR countries:\"en:italy\") OR code:*)", query, StringComparison.Ordinal);
    }

    [Fact]
    public async Task One_product_under_many_barcodes_is_listed_once_with_the_local_complete_record()
    {
        var (client, _) = Client((_, _) => Task.FromResult(Json("""
            {"hits":[
              {"code":"0042285009330","product_name":"Nutella","brands":["xx:nutella"],"countries":["en:united-states"],"unique_scans_n":999,
               "nutriments":{"energy-kcal_100g":540.5,"proteins_100g":5.4,"carbohydrates_100g":59,"fat_100g":29.7}},
              {"code":"18025211","product_name":"Nutella","brands":["xx:ferrero","xx:nutella"],"countries":["en:belgium"],"unique_scans_n":1},
              {"code":"3017620422003","product_name":"Nutella","brands":["xx:ferrero","xx:nutella"],"countries":["en:belgium","en:france"],"unique_scans_n":838,
               "nutriments":{"energy-kcal_100g":539,"proteins_100g":6.3,"carbohydrates_100g":57.5,"fat_100g":30.9}},
              {"code":"4008400000001","product_name":"Nutella Biscuits","brands":["xx:nutella"],"countries":["en:belgium"],
               "nutriments":{"energy-kcal_100g":512,"proteins_100g":8,"carbohydrates_100g":62,"fat_100g":25}}
            ]}
            """)));

        var found = (await client.Search("nutella", 20)).Found;

        Assert.Equal([("3017620422003", 539m), ("4008400000001", 512m)], found.Select(f => (f.ExternalId, f.Per100G.Kcal!.Value)));
    }

    [Fact]
    public async Task Down_slow_or_switched_off_means_unavailable()
    {
        var down = Client((_, _) => Task.FromResult(Json("{}", HttpStatusCode.ServiceUnavailable))).Client;
        var refused = Client((_, _) => throw new HttpRequestException("connection refused")).Client;
        var slow = Client(async (_, ct) => { await Task.Delay(5000, ct); return Json("{}"); }, timeoutMs: 100).Client;
        var off = Client((_, _) => throw new InvalidOperationException("must not be called"), enabled: false);

        await Assert.ThrowsAsync<FoodDatabaseUnavailableException>(() => down.Search("skyr", 5));
        await Assert.ThrowsAsync<FoodDatabaseUnavailableException>(() => refused.ByBarcode("3017620422003"));
        await Assert.ThrowsAsync<FoodDatabaseUnavailableException>(() => slow.Search("skyr", 5));
        await Assert.ThrowsAsync<FoodDatabaseUnavailableException>(() => off.Client.Search("skyr", 5));
        Assert.Empty(off.Handler.Requests);
    }

    [Fact]
    public async Task Answers_are_cached_but_failures_are_not()
    {
        var fail = true;
        var (client, handler) = Client((_, _) => fail
            ? Task.FromResult(Json("{}", HttpStatusCode.BadGateway))
            : Task.FromResult(Json(Fixture("product-nutella.json"))));
        using var memory = new MemoryCache(new MemoryCacheOptions());
        var cached = new CachedFoodDatabase(client, memory);

        await Assert.ThrowsAsync<FoodDatabaseUnavailableException>(() => cached.ByBarcode("3017620422003"));
        fail = false;
        var first = await cached.ByBarcode("3017620422003");
        var second = await cached.ByBarcode("3017620422003");

        Assert.Equal(first, second);
        Assert.Equal(2, handler.Requests.Count);
    }
}

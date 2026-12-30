using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Infrastructure.GenericFoods;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace IntegrationTests;

/// <summary>
/// Generic foods (#128): the import fills the table from a FoodData Central download (Fixtures/fdc-sample.json),
/// and food search lists them before Open Food Facts products, over HTTP.
/// </summary>
[Collection(PostgresCollection.Name)]
public sealed class GenericFoodsTests(PostgresFixture db)
{
    /// <summary>The fixture holds both datasets; a real download holds one, so each becomes a file of its own.</summary>
    private static readonly Lazy<IReadOnlyList<string>> Samples = new(() =>
    {
        var fixture = JsonNode.Parse(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "fdc-sample.json")))!.AsObject();
        return [.. fixture.Select(dataset =>
        {
            var path = Path.Combine(AppContext.BaseDirectory, "Fixtures", $"fdc-sample-{dataset.Key}.json");
            File.WriteAllText(path, $"{{\"{dataset.Key}\": {dataset.Value!.ToJsonString()}}}");
            return path;
        })];
    });

    private const string ChiquitaBarcode = "4012345678901";

    /// <summary>Open Food Facts with one branded banana.</summary>
    private sealed class OneBrandedBanana : IFoodDatabase
    {
        public static readonly FoodCandidate Product = new(ChiquitaBarcode, "Banana", "Chiquita",
            new FoodCandidateNutrients(90, 1.1m, 20, 0.3m, 2), 120);

        public Task<FoodSearchResult> Search(string query, int limit, IReadOnlyList<string>? countries = null, string? language = null, CancellationToken ct = default) =>
            Task.FromResult(new FoodSearchResult([Product]));

        public Task<FoodCandidate?> ByBarcode(string barcode, CancellationToken ct = default) =>
            Task.FromResult(barcode == ChiquitaBarcode ? Product : null);
    }

    /// <summary>Imports the sample; into the API's database (made when the API starts) when <paramref name="database"/> is given.</summary>
    private async Task Import(string? database = null)
    {
        await using var ctx = database is null ? db.NewDomainContext() : db.NewDomainContextOn(database);
        await new GenericFoodImporter(ctx, NullLogger<GenericFoodImporter>.Instance).ImportFdc(Samples.Value);
    }

    private static async Task<HttpClient> LoggedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        return client;
    }

    [SkippableFact]
    public async Task A_described_meal_only_gets_foods_that_lead_with_the_whole_word()
    {
        db.SkipIfUnavailable();
        await Import();

        await using var ctx = db.NewDomainContext();
        var foods = new GenericFoodDatabase(ctx);

        Assert.StartsWith("Rice, white", (await foods.ForMeal("rijst", 5))[0].Name, StringComparison.Ordinal);
        var banana = (await foods.ForMeal("banana", 5))[0];
        Assert.StartsWith("Bananas", banana.Name, StringComparison.Ordinal);
        Assert.Equal(89m, banana.Per100G.Kcal);   // the picked food is read whole
        Assert.Empty(await foods.ForMeal("yoplait skyr", 5));
        Assert.Empty(await foods.ForMeal("banan", 0));
        Assert.Empty(await foods.ForMeal("ric", 5));
    }

    [SkippableFact]
    public async Task Ranking_a_meal_reads_only_the_id_and_name()
    {
        db.SkipIfUnavailable();
        await using var ctx = db.NewDomainContext();

        var sql = new GenericFoodDatabase(ctx).MealMatches(["chicken"]).ToQueryString();
        var read = sql[..sql.IndexOf("FROM", StringComparison.Ordinal)];   // the filter may look at the calories, it doesn't load them

        Assert.All(["\"Other\"", "\"Portions\"", "\"Kcal\""], column => Assert.DoesNotContain(column, read, StringComparison.Ordinal));
    }

    [SkippableFact]
    public async Task A_food_without_calories_or_a_macro_is_never_listed()
    {
        db.SkipIfUnavailable();
        await using var ctx = db.NewDomainContext();
        await new GenericFoodImporter(ctx, NullLogger<GenericFoodImporter>.Instance).Upsert(
        [
            new GenericFood { Id = "usda:9200001", Dataset = "USDA", Name = "Zorbel, raw", Kcal = 34, ProteinG = 3, CarbsG = 5, FatG = 1 },
            new GenericFood { Id = "usda:9200002", Dataset = "USDA", Name = "Zorbel", ProteinG = 3, CarbsG = 5, FatG = 1 },
            new GenericFood { Id = "usda:9200003", Dataset = "USDA", Name = "Zorbel, cooked", Kcal = 34, ProteinG = 3 },
        ]);
        var database = new GenericFoodDatabase(ctx);

        var typed = (await database.Search("zorbel", 10)).Found;
        var typo = (await database.Search("zorbell", 10)).Found;
        var meal = await database.ForMeal("zorbel", 10);
        await ctx.GenericFoods.Where(f => f.Id.StartsWith("usda:92000")).ExecuteDeleteAsync();

        Assert.All(new[] { typed, typo, meal }, found => Assert.Equal(["Zorbel, raw"], found.Select(f => f.Name)));
    }

    [SkippableFact]
    public async Task A_dutch_word_finds_the_nevo_food_first_with_another_tables_portions_and_no_translation()
    {
        db.SkipIfUnavailable();
        await using var ctx = db.NewDomainContext();
        GenericFood Food(string id, string dataset, string name, decimal kcal, string? local = null, string? synonyms = null, params GenericFoodPortion[] portions) =>
            new() { Id = id, Dataset = dataset, Name = name, LocalName = local, Synonyms = synonyms, Kcal = kcal, ProteinG = 1, CarbsG = 20, FatG = 0, Portions = [.. portions] };
        await new GenericFoodImporter(ctx, NullLogger<GenericFoodImporter>.Instance).Upsert(
        [
            Food("nevo:9400001", "NEVO", "Parsnip raw", 71, "Pastinaak rauw", "Pastinaak rauw|Pastinaken"),
            Food("nevo:9400002", "NEVO", "Parsnip boiled", 65, "Pastinaak gekookt", "Pastinaak gekookt"),
            Food("nevo:9400003", "NEVO", "Snack zwiebelkroon", 250, "Zwiebelkroon speciaal", "Zwiebelkroon speciaal"),
            Food("usda:9400004", "USDA", "Parsnips, raw", 75, portions: new GenericFoodPortion("1 medium", 119)),
        ]);
        var database = new GenericFoodDatabase(ctx);

        var typed = (await database.Search("pastinaken", 10, language: "nl")).Found;
        var meal = await database.ForMeal("pastinaken", 10, "nl");
        var english = (await database.Search("zwiebelkroon", 10, language: "en")).Found;
        await ctx.GenericFoods.Where(f => f.Id.Contains(":94000")).ExecuteDeleteAsync();

        Assert.Equal(("nevo:9400001", "Pastinaak rauw"), (typed[0].ExternalId, typed[0].Name));
        Assert.Contains(typed[0].Portions!, p => p is { Name: "≈ 1 medium", Grams: 119 });
        Assert.Contains(typed, f => f.ExternalId == "usda:9400004");
        Assert.StartsWith("nevo:940000", meal[0].ExternalId);
        Assert.Equal("nevo:9400003", Assert.Single(english).ExternalId);   // a Dutch word in an app in English
    }

    [SkippableFact]
    public async Task Everyday_words_list_what_people_mean_by_them_first()
    {
        db.SkipIfUnavailable();
        await using var ctx = db.NewDomainContext();
        string[] names = ["Coffee, ground", "Coffee, brewed", "Beer", "Beer with sparkling wine", "Wine, red", "Wine jelly", "Spaghetti, spinach, dry",
            "Pasta, dry, enriched, spaghetti", "Egg white, cooked", "Duck egg boiled", "Eggs boiled", "Milk, dry, reconstituted, nonfat",
            "Milk, fat free (skim)", "Quark, plain, 0% fat", "Fruit quark", "Pasta, cooked", "Spaghetti squash, cooked", "Cookie", "Beef, ground, cooked",
            "Rice, white, raw", "Rice, cooked", "Toast gluten-free", "Bread, white, toasted", "Polenta or maize/corn semolina, pre-cooked, raw",
            "Polenta or maize/corn semolina, cooked, no added salt", "Lamb breast, boiled", "Lamb, meat, cooked (average)"];
        await new GenericFoodImporter(ctx, NullLogger<GenericFoodImporter>.Instance).Upsert([.. names.Select((name, i) =>
            new GenericFood { Id = $"usda:930000{i:00}", Dataset = "USDA", Name = name, Kcal = 50, ProteinG = 3, CarbsG = 5, FatG = 1 })]);
        var database = new GenericFoodDatabase(ctx);

        var first = new List<string>();
        foreach (var query in new[] { "koffie", "bier", "wijn", "spaghetti", "gekookt ei", "magere melk", "kwark" })
            first.Add((await database.Search(query, 5, language: "nl")).Found[0].ExternalId);
        var described = (await database.ForMeal("koffie", 1, "nl"))[0].ExternalId;
        var plate = await database.ForMeal("spaghetti", 5, "nl");
        var meals = new List<string>();
        foreach (var (meal, language) in new[] { ("riz", "fr"), ("toast", "en"), ("polenta", "nl"), ("lamsvlees", "nl") })
            meals.Add((await database.ForMeal(meal, 1, language))[0].ExternalId);
        var rice = (await database.Search("reis", 5, language: "de")).Found[0].ExternalId;
        var cookies = (await database.Search("cookies", 5)).Found;
        var minced = await database.ForMeal("ground beef", 5);
        await ctx.GenericFoods.Where(f => f.Id.StartsWith("usda:930000")).ExecuteDeleteAsync();

        Assert.Equal(["Coffee, brewed", "Beer", "Wine, red", "Pasta, dry, enriched, spaghetti", "Eggs boiled", "Milk, fat free (skim)", "Quark, plain, 0% fat"],
            first.Select(id => names[int.Parse(id[^2..], System.Globalization.CultureInfo.InvariantCulture)]));
        Assert.Equal("usda:93000001", described);
        Assert.Equal(["usda:93000020", "usda:93000022", "usda:93000024", "usda:93000026"], meals);   // cooked, and plain toast
        Assert.Equal("usda:93000020", rice);
        Assert.Contains(cookies, f => f.ExternalId == "usda:93000017");   // the plural finds the singular
        Assert.Contains(minced, f => f.ExternalId == "usda:93000018");    // "ground beef" is "Beef, ground"
        Assert.Equal("usda:93000015", plate[0].ExternalId);
        Assert.DoesNotContain(plate, f => f.ExternalId == "usda:93000016");
    }

    [SkippableFact]
    public async Task Searching_words_uses_the_trigram_indexes()
    {
        db.SkipIfUnavailable();
        await using var ctx = db.NewDomainContext();
        // Rolled back at the end, so the filler rows never reach other tests.
        await using var transaction = await ctx.Database.BeginTransactionAsync();
        ctx.GenericFoods.AddRange(Enumerable.Range(0, 5000)
            .Select(i => new GenericFood { Id = $"usda:{8000000 + i}", Dataset = "USDA", Name = $"Filler food {i}" }));
        await ctx.SaveChangesAsync();
        await ctx.Database.ExecuteSqlRawAsync("""ANALYZE "GenericFoods" """);
        await ctx.Database.ExecuteSqlRawAsync("SET LOCAL enable_seqscan = off");

        await using var command = new GenericFoodDatabase(ctx).WithEvery(["chicken", "breast"])
            .OrderBy(f => f.Name.Length).ThenBy(f => f.Name).Take(300).CreateDbCommand();
        command.Transaction = transaction.GetDbTransaction();
        command.CommandText = "EXPLAIN " + command.CommandText;
        var plan = new List<string>();
        await using (var reader = await command.ExecuteReaderAsync())
            while (await reader.ReadAsync())
                plan.Add(reader.GetString(0));

        var text = string.Join('\n', plan);
        Assert.Contains("IX_GenericFoods_Name", text, StringComparison.Ordinal);
        Assert.Contains("IX_GenericFoods_LocalName", text, StringComparison.Ordinal);
    }

    [SkippableFact]
    public async Task The_import_fills_the_table_once_and_search_ranks_the_plain_food_first()
    {
        db.SkipIfUnavailable();
        await Import();
        await Import();   // again: replaces the rows, no duplicates

        await using var ctx = db.NewDomainContext();
        var rows = ctx.GenericFoods.Count(f => f.Id == "usda:173944");
        var found = (await new GenericFoodDatabase(ctx).Search("banana", 10)).Found;
        var nothing = (await new GenericFoodDatabase(ctx).Search("zzqx nothing", 10)).Found;
        var typo = (await new GenericFoodDatabase(ctx).Search("bananna", 10)).Found;

        Assert.Equal(1, rows);
        Assert.Equal(["Bananas, raw", "Babyfood, fruit, bananas with tapioca, strained",
            "Bread, banana, prepared from recipe, made with margarine"], found.Select(f => f.Name));
        Assert.Equal((FoodSource.Generic, "USDA", 89m), (found[0].Source, found[0].Dataset, found[0].Per100G.Kcal));
        Assert.Equal(358m, found[0].Per100G.Other!["potassium"]); // the jsonb column round-trips
        Assert.Contains(new FoodCandidatePortion("1 medium (7\" to 7-7/8\" long)", 118), found[0].Portions!);
        Assert.Empty(nothing);
        Assert.Equal("Bananas, raw", typo[0].Name);   // nothing as typed: typos forgiven, the plain food first
    }

    /// <summary>Imports the BLS and Ciqual samples, runs <paramref name="test"/>, and takes them out again so other tests see only USDA.</summary>
    private async Task WithGermanAndFrenchFoods(Func<GenericFoodDatabase, Task> test)
    {
        await using var ctx = db.NewDomainContext();
        var importer = new GenericFoodImporter(ctx, NullLogger<GenericFoodImporter>.Instance);
        try
        {
            Assert.Equal(3, await importer.ImportFdcFile(Path.Combine(AppContext.BaseDirectory, "Fixtures", "bls-sample.xlsx")));
            Assert.Equal(2, await importer.ImportFdcFile(Path.Combine(AppContext.BaseDirectory, "Fixtures", "ciqual-sample"), "ciqual-sample"));
            await test(new GenericFoodDatabase(db.NewDomainContext()));
        }
        finally
        {
            await using var clean = db.NewDomainContext();
            await clean.GenericFoods.Where(f => f.Id.StartsWith("bls:") || f.Id.StartsWith("ciqual:")).ExecuteDeleteAsync();
            await clean.GenericFoodImports.Where(i => i.File == "bls-sample.xlsx" || i.File == "ciqual-sample").ExecuteDeleteAsync();
        }
    }

    [SkippableFact]
    public async Task BLS_and_Ciqual_foods_are_found_by_their_german_or_french_name_and_their_english_one()
    {
        db.SkipIfUnavailable();
        await WithGermanAndFrenchFoods(async foods =>
        {
            Assert.Contains("bls:M713500", (await foods.Search("quark", 10)).Found.Select(f => f.ExternalId));
            Assert.Contains("bls:M713500", (await foods.Search("speisequark", 10)).Found.Select(f => f.ExternalId));
            var blanc = (await foods.Search("fromage blanc", 10, language: "fr")).Found;
            Assert.Contains("ciqual:19646", blanc.Select(f => f.ExternalId));
            Assert.All(blanc.Where(f => f.ExternalId.StartsWith("ciqual:")), f => Assert.Equal("Ciqual", f.Dataset));
        });
    }

    [SkippableFact]
    public async Task Each_dataset_shows_its_names_in_its_own_language_and_english_elsewhere()
    {
        db.SkipIfUnavailable();
        await WithGermanAndFrenchFoods(async foods =>
        {
            Assert.Equal("Speisequark Fettstufe, 40 % Fett i. Tr.", (await foods.Search("quark", 10, language: "de")).Found.Single(f => f.ExternalId == "bls:M713500").Name);
            Assert.Equal("Quark 40 % fat in dry matter", (await foods.Search("quark", 10, language: "fr")).Found.Single(f => f.ExternalId == "bls:M713500").Name);
            Assert.Equal("Fromage blanc, nature, 2-3% MG", (await foods.Search("quark", 10, language: "fr")).Found.Single(f => f.ExternalId == "ciqual:19646").Name);
        });
    }

    [SkippableFact]
    public async Task The_same_food_in_two_datasets_is_listed_once()
    {
        db.SkipIfUnavailable();
        await WithGermanAndFrenchFoods(async foods =>
        {
            await using var ctx = db.NewDomainContext();
            // USDA also lists "Quark, plain, 2-3% fat": the same name as Ciqual's.
            await new GenericFoodImporter(ctx, NullLogger<GenericFoodImporter>.Instance).Upsert(
                [new GenericFood { Id = "usda:999001", Dataset = "USDA", Name = "Quark, plain, 2-3% fat", Kcal = 80 }]);
            try
            {
                var found = (await foods.Search("quark plain 2-3% fat", 10)).Found;
                Assert.Single(found, f => f.Name == "Quark, plain, 2-3% fat");
            }
            finally
            {
                await ctx.GenericFoods.Where(f => f.Id == "usda:999001").ExecuteDeleteAsync();
            }
        });
    }

    [SkippableFact]
    public async Task A_typo_or_a_half_typed_word_finds_the_food()
    {
        db.SkipIfUnavailable();
        await Import();
        await using var ctx = db.NewDomainContext();
        await new GenericFoodImporter(ctx, NullLogger<GenericFoodImporter>.Instance).Upsert(
        [
            new GenericFood { Id = "usda:9100001", Dataset = "USDA", Name = "Broccoli, raw", Kcal = 34, ProteinG = 3, CarbsG = 5, FatG = 1 },
            new GenericFood { Id = "usda:9100002", Dataset = "USDA", Name = "Soup, broccoli", Kcal = 40, ProteinG = 3, CarbsG = 5, FatG = 1 },
            new GenericFood { Id = "usda:9100003", Dataset = "USDA", Name = "Chicken, ground, raw", Kcal = 143, ProteinG = 3, CarbsG = 5, FatG = 1 },
        ]);
        var database = new GenericFoodDatabase(ctx);

        var typo = (await database.Search("brocoli", 10)).Found;
        var half = (await database.Search("chick", 10)).Found;
        await ctx.GenericFoods.Where(f => f.Id.StartsWith("usda:91000")).ExecuteDeleteAsync();

        // The plain food first, though "Soup, broccoli" is the shorter name in the same number of edits.
        Assert.Equal(["Broccoli, raw", "Soup, broccoli"], typo.Select(f => f.Name));
        Assert.Contains("Chicken, ground, raw", half.Select(f => f.Name));
    }

    [SkippableFact]
    public async Task Dutch_and_French_words_find_the_generic_food_and_the_same_name_is_listed_once()
    {
        db.SkipIfUnavailable();
        await Import();
        await using var ctx = db.NewDomainContext();
        await new GenericFoodImporter(ctx, NullLogger<GenericFoodImporter>.Instance).Upsert(
        [
            new GenericFood { Id = "usda:9000001", Dataset = "USDA", Name = "Bananas, Raw", Kcal = 97 },
            new GenericFood { Id = "usda:9000002", Dataset = "USDA", Name = "Fish, tuna, skipjack, raw", Kcal = 103 },
        ]);
        var database = new GenericFoodDatabase(ctx);

        var dutch = (await database.Search("banaan", 10)).Found;
        var french = (await database.Search("Banane", 10)).Found;
        var chicken = (await database.Search("kip", 10)).Found;
        var inside = (await database.Search("jack", 10)).Found;
        await ctx.GenericFoods.Where(f => f.Id == "usda:9000001" || f.Id == "usda:9000002").ExecuteDeleteAsync();

        Assert.Equal("Bananas, raw", dutch[0].Name, ignoreCase: true);
        Assert.Equal(dutch.Select(f => f.ExternalId), french.Select(f => f.ExternalId));
        Assert.Single(dutch, f => f.Name.Equals("Bananas, raw", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(["Chicken, breast, boneless, skinless, raw"], chicken.Select(f => f.Name));
        Assert.DoesNotContain(inside, f => f.Name.Contains("skipjack", StringComparison.Ordinal));
    }

    [SkippableFact]
    public async Task Search_lists_generic_foods_first_with_portions_and_saving_twice_keeps_one_copy()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db, b => b.ConfigureTestServices(s =>
            s.AddScoped<IFoodDatabase>(sp => new CombinedFoodDatabase(sp.GetRequiredService<GenericFoodDatabase>(),
                new OneBrandedBanana(), sp.GetRequiredService<ILogger<CombinedFoodDatabase>>()))));
        using var client = await LoggedIn(factory);
        await Import(BloomApiFactory.Database);

        var found = await client.GetFromJsonAsync<JsonElement>("/api/food/search?q=banana");
        var products = found.GetProperty("products").EnumerateArray().ToList();
        var banana = products[0];
        var byBarcode = await client.GetFromJsonAsync<JsonElement>($"/api/food/search?q={ChiquitaBarcode}");
        var branded = await client.GetFromJsonAsync<JsonElement>("/api/food/search?q=chiquita%20banana");

        Assert.Equal(("usda:173944", "Generic", "USDA", "Bananas, raw"),
            (banana.GetProperty("externalId").GetString(), banana.GetProperty("source").GetString(),
                banana.GetProperty("dataset").GetString(), banana.GetProperty("name").GetString()));
        Assert.Equal(89m, banana.GetProperty("per100G").GetProperty("kcal").GetDecimal());
        Assert.Equal(8.7m, banana.GetProperty("per100G").GetProperty("other").GetProperty("vitamin_c").GetDecimal());
        Assert.Contains(banana.GetProperty("servings").EnumerateArray(), s =>
            s.GetProperty("name").GetString() == "1 medium (7\" to 7-7/8\" long)" && s.GetProperty("grams").GetDecimal() == 118m);
        Assert.Equal("OpenFoodFacts", products[^1].GetProperty("source").GetString());
        Assert.False(found.GetProperty("onlineUnavailable").GetBoolean());
        Assert.Equal([ChiquitaBarcode], byBarcode.GetProperty("products").EnumerateArray().Select(p => p.GetProperty("externalId").GetString()));
        Assert.Equal("Chiquita", branded.GetProperty("products")[0].GetProperty("brand").GetString());

        var body = new
        {
            externalId = "usda:173944",
            source = "Generic",
            name = "Bananas, raw",
            per100G = new { kcal = 89, proteinG = 1.09, carbsG = 22.8, fatG = 0.33, fibreG = 2.6 },
            servings = new[] { new { name = "1 medium (7\" to 7-7/8\" long)", grams = 118 } },
        };
        var first = await (await client.PostAsJsonAsync("/api/food/foods/from-database", body)).Content.ReadFromJsonAsync<JsonElement>();
        var second = await (await client.PostAsJsonAsync("/api/food/foods/from-database", body)).Content.ReadFromJsonAsync<JsonElement>();
        var copies = (await client.GetFromJsonAsync<JsonElement>("/api/food/foods")).EnumerateArray()
            .Where(f => f.GetProperty("externalId").GetString() == "usda:173944").ToList();
        var foodId = first.GetProperty("food").GetProperty("id").GetGuid();
        await client.DeleteAsync($"/api/food/foods/{foodId}");

        Assert.True(first.GetProperty("created").GetBoolean());
        Assert.False(second.GetProperty("created").GetBoolean());
        Assert.Equal("Generic", Assert.Single(copies).GetProperty("source").GetString());
        Assert.Equal(118m, copies[0].GetProperty("servings")[0].GetProperty("grams").GetDecimal());
    }

    [SkippableFact]
    public async Task With_open_food_facts_down_search_still_returns_generic_foods_with_a_note()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);   // OpenFoodFacts:Enabled = false
        using var client = await LoggedIn(factory);
        await Import(BloomApiFactory.Database);

        var response = await client.GetAsync("/api/food/search?q=banana");
        var found = await response.Content.ReadFromJsonAsync<JsonElement>();

        response.EnsureSuccessStatusCode();
        Assert.True(found.GetProperty("onlineUnavailable").GetBoolean());
        Assert.Equal("Bananas, raw", found.GetProperty("products")[0].GetProperty("name").GetString());
        Assert.All(found.GetProperty("products").EnumerateArray(), p => Assert.Equal("Generic", p.GetProperty("source").GetString()));
    }
}

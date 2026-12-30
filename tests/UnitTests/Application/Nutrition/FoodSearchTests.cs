using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>Food search across your own foods and the food database, and saving products (#108).</summary>
public sealed class FoodSearchTests : ApplicationTestBase
{
    private static readonly FoodCandidate Skyr = new("3329770077003", "Skyr nature 0%", "Yoplait",
        new FoodCandidateNutrients(57, 9.5m, 3.6m, 0.5m, 0), 150);
    private static readonly FoodCandidate SkyrNoKcal = new("6111246721261", "Skyr drink", null,
        new FoodCandidateNutrients(null, 7.3m, 6.1m, 12, null), null);
    private static readonly FoodCandidate Nutella = new("3017620422003", "Nutella", "Ferrero",
        new FoodCandidateNutrients(539, 6.3m, 57.5m, 30.9m, 0), null);

    private readonly UserId _alice = Bloom.Domain.Shared.EntityId.New<UserId>();
    private readonly UserId _bob = Bloom.Domain.Shared.EntityId.New<UserId>();
    private readonly StubFoodDatabase _database = new(Skyr, SkyrNoKcal, Nutella);

    private SearchFoods Search(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), _database, CreateLogger<SearchFoods>());
    private SaveDatabaseFood Save(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<SaveDatabaseFood>());
    private CreateFood Create(UserId user) => new(UnitOfWork, StubCurrentUser.With(user), CreateLogger<CreateFood>());

    private static SaveDatabaseFoodInput AsInput(ProductData p) => new(p.ExternalId, p.Name, p.Brand,
        new NutrientsData(p.Per100G.Kcal ?? 0, p.Per100G.ProteinG ?? 0, p.Per100G.CarbsG ?? 0, p.Per100G.FatG ?? 0, p.Per100G.FibreG),
        p.Servings, p.Source);

    [Fact]
    public async Task Search_ShouldListOwnFoodsFirst_ThenDatabaseProducts()
    {
        await Create(_alice).Execute(new CreateFoodInput("Homemade skyr bowl", null, new NutrientsData(90, 8, 10, 2)));

        var result = await Search(_alice).Execute(new SearchFoodsInput("skyr"));

        Assert.Equal(["Homemade skyr bowl"], result.Foods.Select(f => f.Name));
        Assert.Equal(["Skyr nature 0%"], result.Products.Select(p => p.Name));   // the drink has no calories
        Assert.False(result.OnlineUnavailable);
    }

    [Theory]
    [InlineData("banaan", "nl", "Bananas, raw")]
    [InlineData("chicken", "en", "Kipfilet")]
    public async Task Search_finds_your_own_foods_saved_in_another_language(string query, string language, string saved)
    {
        await Create(_alice).Execute(new CreateFoodInput(saved, null, new NutrientsData(90, 8, 10, 2)));
        var search = new SearchFoods(UnitOfWork, StubCurrentUser.With(_alice), _database, CreateLogger<SearchFoods>(),
            new Bloom.Infrastructure.GenericFoods.FoodWords());

        var result = await search.Execute(new SearchFoodsInput(query, language));

        Assert.Equal([saved], result.Foods.Select(f => f.Name));
    }

    [Fact]
    public async Task A_translation_doesnt_find_a_food_by_its_brand_or_the_middle_of_a_word()
    {
        await Create(_alice).Execute(new CreateFoodInput("XL Cookies", "Milka", new NutrientsData(510, 6, 62, 26)));
        await Create(_alice).Execute(new CreateFoodInput("Whole milk", null, new NutrientsData(64, 3, 5, 4)));
        var search = new SearchFoods(UnitOfWork, StubCurrentUser.With(_alice), _database, CreateLogger<SearchFoods>(),
            new Bloom.Infrastructure.GenericFoods.FoodWords());

        Assert.Equal(["Whole milk"], (await search.Execute(new SearchFoodsInput("melk", "nl"))).Foods.Select(f => f.Name));
    }

    [Fact]
    public async Task A_local_search_gives_your_foods_and_the_common_ones_without_asking_for_products()
    {
        await Create(_alice).Execute(new CreateFoodInput("Homemade skyr bowl", null, new NutrientsData(90, 8, 10, 2)));
        var search = new SearchFoods(UnitOfWork, StubCurrentUser.With(_alice), _database, CreateLogger<SearchFoods>(), generic: new StubGenericFoods("Skyr, plain"));

        var result = await search.Execute(new SearchFoodsInput("skyr", LocalOnly: true));

        Assert.Equal(["Homemade skyr bowl"], result.Foods.Select(f => f.Name));
        Assert.Equal(["Skyr, plain"], result.Products.Select(p => p.Name));
        Assert.Equal(0, _database.Calls);
    }

    [Fact]
    public async Task Search_asks_for_the_countries_the_user_picked_and_none_otherwise()
    {
        await Search(_alice).Execute(new SearchFoodsInput("skyr"));
        Assert.Null(_database.LastCountries);

        var user = User.Create("a@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        user.UpdatePreferences(new PreferenceChanges { FoodCountries = ["en:france", "en:spain"] });
        await UserRepository.Save(user);
        await Search(user.Id).Execute(new SearchFoodsInput("skyr"));

        Assert.Equal(["en:france", "en:spain"], _database.LastCountries!);
    }

    [Fact]
    public void An_unknown_country_or_too_many_are_refused_and_none_means_the_default()
    {
        static UserPreferences Pick(params string[] countries) => UserPreferences.Default.Apply(new PreferenceChanges { FoodCountries = countries });

        Assert.ThrowsAny<Exception>(() => Pick("en:france", "en:atlantis"));
        Assert.ThrowsAny<Exception>(() => Pick([.. Bloom.Domain.Nutrition.FoodRegions.Countries.Take(Bloom.Domain.Nutrition.FoodRegions.MaxPicked + 1)]));
        Assert.Equal(["en:france"], Pick("en:france", "en:france").FoodCountries);
        Assert.Empty(Pick("en:france").Apply(new PreferenceChanges { FoodCountries = [] }).FoodCountries);
    }

    [Fact]
    public async Task Search_ByBarcode_ShouldShowTheProductWithItsValuesPer100G_AndServing()
    {
        var result = await Search(_alice).Execute(new SearchFoodsInput(" 3329770077003 "));

        var product = Assert.Single(result.Products);
        Assert.Equal(new ProductNutrientsData(57, 9.5m, 3.6m, 0.5m, 0), product.Per100G with { Other = null });
        Assert.Empty(product.Per100G.Other!); // the fake database knows only the macros
        Assert.Equal([new ServingSizeData("1 serving", 150)], product.Servings);
        Assert.True(product.Complete);
        Assert.Empty(result.Foods);
    }

    [Fact]
    public async Task SavingTheSameProductTwice_ShouldKeepOneCopy_AndSearchShouldReturnThatCopy()
    {
        var product = (await Search(_alice).Execute(new SearchFoodsInput("3329770077003"))).Products.Single();

        var first = await Save(_alice).Execute(AsInput(product));
        var second = await Save(_alice).Execute(AsInput(product) with { Name = "Something else" });
        var again = await Search(_alice).Execute(new SearchFoodsInput("3329770077003"));
        var byName = await Search(_alice).Execute(new SearchFoodsInput("skyr"));

        Assert.True(first.Created);
        Assert.False(second.Created);
        Assert.Equal(first.Food.Id, second.Food.Id);
        Assert.Equal("Skyr nature 0%", second.Food.Name);
        Assert.Equal("OpenFoodFacts", first.Food.Source);
        Assert.Equal("3329770077003", first.Food.ExternalId);
        Assert.Single(FoodRepository.All);
        Assert.Equal(first.Food.Id, Assert.Single(again.Foods).Id);
        Assert.Empty(again.Products);
        Assert.Equal([first.Food.Id], byName.Foods.Select(f => f.Id));
        Assert.Empty(byName.Products);
    }

    [Fact]
    public async Task ASavedProduct_ShouldHideItsDuplicates_ButNotOtherFlavoursOrBrands()
    {
        var twin = Skyr with { ExternalId = "3329770000009", Name = "SKYR nature 0% 450g", Per100G = new FoodCandidateNutrients(64, 9, 4, 1, 0) };
        var vanilla = Skyr with { ExternalId = "3329770000010", Name = "Skyr vanille" };
        var otherBrand = Skyr with { ExternalId = "5400000000010", Brand = "Delhaize" };
        var search = new SearchFoods(UnitOfWork, StubCurrentUser.With(_alice), new StubFoodDatabase(twin, vanilla, otherBrand), CreateLogger<SearchFoods>());
        await Save(_alice).Execute(new SaveDatabaseFoodInput(Skyr.ExternalId, Skyr.Name, Skyr.Brand, new NutrientsData(57, 9.5m, 3.6m, 0.5m)));

        var byName = await search.Execute(new SearchFoodsInput("skyr"));
        var scanned = await search.Execute(new SearchFoodsInput(twin.ExternalId));

        Assert.Equal(["3329770077003"], byName.Foods.Select(f => f.ExternalId));
        Assert.Equal(["3329770000010", "5400000000010"], byName.Products.Select(p => p.ExternalId));
        Assert.Equal([twin.ExternalId], scanned.Products.Select(p => p.ExternalId));
    }

    [Fact]
    public async Task AnotherUsersCopy_ShouldNotCountAsYours()
    {
        var product = (await Search(_bob).Execute(new SearchFoodsInput("3329770077003"))).Products.Single();
        await Save(_bob).Execute(AsInput(product));

        var result = await Search(_alice).Execute(new SearchFoodsInput("3329770077003"));

        Assert.Empty(result.Foods);
        Assert.Single(result.Products);
    }

    [Fact]
    public async Task DatabaseDown_ShouldStillReturnOwnFoods_AndSaySo()
    {
        await Create(_alice).Execute(new CreateFoodInput("Skyr with honey", null, new NutrientsData(110, 9, 15, 1)));
        var product = (await Search(_alice).Execute(new SearchFoodsInput("3017620422003"))).Products.Single();
        await Save(_alice).Execute(AsInput(product));
        _database.Down = true;

        var byName = await Search(_alice).Execute(new SearchFoodsInput("skyr"));
        var byBarcode = await Search(_alice).Execute(new SearchFoodsInput("3017620422003"));

        Assert.True(byName.OnlineUnavailable);
        Assert.Equal(["Skyr with honey"], byName.Foods.Select(f => f.Name));
        Assert.Empty(byName.Products);
        // A barcode one of your foods has is answered by that food: the database isn't asked, so nothing is missing.
        Assert.False(byBarcode.OnlineUnavailable);
        Assert.Equal(["Nutella"], byBarcode.Foods.Select(f => f.Name));
    }

    [Fact]
    public async Task AProductWithoutKcal_ShouldBeIncomplete_AndCantBeSavedHalfEmpty()
    {
        var product = (await Search(_alice).Execute(new SearchFoodsInput("6111246721261"))).Products.Single();

        Assert.False(product.Complete);
        Assert.Null(product.Per100G.Kcal);
        // Saving needs every value: the API's required kcal makes the client ask for it first; filled in, it saves.
        var saved = await Save(_alice).Execute(AsInput(product) with { Per100G = new NutrientsData(150, 7.3m, 6.1m, 12) });
        Assert.Equal(150, saved.Food.Per100G.Kcal);
    }

    [Fact]
    public async Task ImplausibleProductValues_ShouldBeIncomplete()
    {
        var odd = new FoodCandidate("12345678", "Typo bar", null, new FoodCandidateNutrients(4500, 6, 57, 31, null), null);
        var search = new SearchFoods(UnitOfWork, StubCurrentUser.With(_alice), new StubFoodDatabase(odd), CreateLogger<SearchFoods>());

        var product = (await search.Execute(new SearchFoodsInput("12345678"))).Products.Single();

        Assert.False(product.Complete);
    }

    [Fact]
    public async Task AScannedProductWhoseValuesContradict_ShouldBeFound_ButAskToCheckIt()
    {
        var typo = new FoodCandidate("12345678", "Mosterd", null, new FoodCandidateNutrients(127, 6.9m, 1.1m, 53, null), null);
        var search = new SearchFoods(UnitOfWork, StubCurrentUser.With(_alice), new StubFoodDatabase(typo), CreateLogger<SearchFoods>());

        var product = (await search.Execute(new SearchFoodsInput("12345678"))).Products.Single();

        Assert.False(product.Complete);
    }

    [Theory]
    [InlineData("a")]
    [InlineData(" ")]
    public async Task Search_TooShort_ShouldSayWhy(string query)
    {
        var e = await Assert.ThrowsAsync<InvalidNutritionException>(() => Search(_alice).Execute(new SearchFoodsInput(query)));
        Assert.Equal("Type at least 2 characters to search.", e.Message);
        Assert.Equal(0, _database.Calls);
    }

    [Theory]
    [InlineData("12345")]
    [InlineData("12345678901234567")]
    [InlineData("abc12345")]
    public async Task Save_WithAnInvalidBarcode_ShouldSayWhy(string barcode)
    {
        var e = await Assert.ThrowsAsync<InvalidNutritionException>(() =>
            Save(_alice).Execute(new SaveDatabaseFoodInput(barcode, "Thing", null, new NutrientsData(100, 1, 1, 1))));
        Assert.Equal("A barcode is 6 to 14 digits.", e.Message);
    }
}

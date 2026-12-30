using Bloom.Infrastructure.GenericFoods;

namespace UnitTests.Infrastructure.GenericFoods;

/// <summary>Dutch, French, German and British food words in USDA's American English (#151, #265).</summary>
public sealed class EuropeanFoodWordsTests
{
    [Theory]
    [InlineData("Banaan", "banana")]
    [InlineData("kipfilet gekookt", "chicken breast cooked")]
    [InlineData("pommes de terre", "potato")]
    [InlineData("pomme", "apple")]
    [InlineData("crème", "cream")]
    [InlineData("pinda's", "peanut")]
    [InlineData("œuf", "egg")]
    [InlineData("courgette", "zucchini")]
    [InlineData("Ben & Jerry's", "Ben & Jerry's")]
    [InlineData("chicken breast", "chicken breast")]
    public void Known_words_are_replaced_and_the_rest_stays(string query, string usda)
    {
        Assert.Equal(usda, EuropeanFoodWords.ToUsda(query));
    }

    [Theory]
    [InlineData("kipfilet", "nl", "chicken breast")]
    [InlineData("poulet", "fr", "chicken")]
    [InlineData("Hähnchen", "de", "chicken")]
    [InlineData("Hähnchenbrust", "de", "chicken breast")]
    [InlineData("Reis", "de", "rice")]
    [InlineData("Kartoffeln", "de", "potato")]
    [InlineData("rijst", "nl", "rice")]
    [InlineData("kiwi", "nl", "kiwifruit")]
    [InlineData("gehakt", "nl", "ground beef")]
    [InlineData("rode kool", "nl", "cabbage red")]
    [InlineData("griekse yoghurt", "nl", "yogurt greek")]
    [InlineData("volkorenbrood", "nl", "bread whole wheat")]
    [InlineData("frietjes", "nl", "potatoes french fried")]
    [InlineData("sinaasappelsap", "nl", "orange juice")]
    public void The_same_food_is_found_in_every_language(string query, string language, string usda)
    {
        Assert.Equal(usda, EuropeanFoodWords.ToUsda(query, language));
    }

    [Theory]
    [InlineData("paprika", "nl", "peppers sweet")]
    [InlineData("paprika", "de", "peppers sweet")]
    [InlineData("paprika", "en", "paprika")]   // the spice
    [InlineData("paprika", "fr", "paprika")]
    [InlineData("paprika", null, "paprika")]
    [InlineData("thé", "fr", "tea")]
    [InlineData("thé", "en", "thé")]   // "the" is an English word
    public void A_word_that_is_another_food_in_another_language_follows_the_app_language(string query, string? language, string usda)
    {
        Assert.Equal(usda, EuropeanFoodWords.ToUsda(query, language));
    }

    [Theory]
    [InlineData("koffie", "coffee")]
    [InlineData("thee", "tea")]
    [InlineData("radijzen", "radishes")]
    [InlineData("snoeptomaten", "tomato grape")]
    [InlineData("kalkoenfilet", "turkey breast")]
    [InlineData("light witte kaas", "cheese cottage lowfat")]
    [InlineData("plattekaas", "quark plain")]
    [InlineData("kwark", "quark plain")]
    [InlineData("magere melk", "milk skim")]
    [InlineData("bier", "beer")]
    [InlineData("rode wijn", "wine red")]
    [InlineData("eiwitpoeder", "protein powder")]
    [InlineData("hagelslag", "chocolate sprinkles")]
    [InlineData("gekookt ei", "egg boiled")]
    [InlineData("koffie met melk", "coffee latte")]
    [InlineData("koffie verkeerd", "coffee latte")]
    [InlineData("boterham met kaas", "cheese sandwich")]
    public void The_words_people_type_for_everyday_food_are_known(string query, string usda)
    {
        Assert.Equal(usda, EuropeanFoodWords.ToUsda(query));
    }

    [Theory]
    [InlineData("dindefilet", "turkey breast")]          // turkey + fillet
    [InlineData("aardbeiyoghurt", "yogurt strawberries")] // strawberry + yoghurt
    [InlineData("rundfilet", "rundfilet")]               // beef fillet isn't a breast
    [InlineData("buffelkaas", "buffelkaas")]             // buffalo isn't known: stays as typed
    public void A_compound_is_split_in_the_food_and_what_it_is_made_of(string query, string usda)
    {
        Assert.Equal(usda, EuropeanFoodWords.ToUsda(query));
    }

    [Theory]
    [InlineData("kippen", "nl", "chicken")]
    [InlineData("boterhammen", "nl", "sandwich")]
    [InlineData("poulets", "fr", "chicken")]
    [InlineData("Zwiebeln", "de", "onion")]
    [InlineData("Hähnchen", "de", "chicken")]
    [InlineData("tomaten", "nl", "tomato")]
    public void A_plural_that_is_not_listed_is_read_as_its_singular(string query, string language, string usda)
    {
        Assert.Equal(usda, EuropeanFoodWords.ToUsda(query, language));
    }

    [Theory]
    [InlineData("pains")]   // English "pains" must not become bread
    [InlineData("looks")]
    [InlineData("tees")]
    public void English_and_unknown_languages_never_depluralise(string query)
    {
        Assert.Equal(query, EuropeanFoodWords.ToUsda(query, "en"));
        Assert.Equal(query, EuropeanFoodWords.ToUsda(query));
    }

    [Fact]
    public void Variants_list_the_other_words_for_a_food_and_leave_out_short_ones()
    {
        Assert.Contains("kip", EuropeanFoodWords.Variants("chicken"));
        Assert.Contains("banana", EuropeanFoodWords.Variants("banaan", "nl"));
        Assert.DoesNotContain("ei", EuropeanFoodWords.Variants("egg"));
        Assert.Empty(EuropeanFoodWords.Variants("Ben & Jerry's"));
    }
}

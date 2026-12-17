using Bloom.Application.Nutrition;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// Everyday foods in Dutch, French and British English, in the words USDA uses: its names are American English only.
/// Words that mean another food in English are left out ("raisin", "prune", "lard", "chips").
/// </summary>
public static class EuropeanFoodWords
{
    private const int LongestPhrase = 3;

    /// <summary>The words of a query, with the ones known here replaced. The food itself comes first, so ranking sees it lead.</summary>
    public static string ToUsda(string query)
    {
        var words = FoodIdentity.Words(query);
        var result = new List<string>();
        var known = false;
        for (var i = 0; i < words.Count;)
        {
            var taken = 1;
            var replacement = words[i];
            for (var length = Math.Min(LongestPhrase, words.Count - i); length > 0; length--)
            {
                if (!Usda.TryGetValue(string.Join(' ', words.Skip(i).Take(length)), out var usda)) continue;
                (taken, replacement, known) = (length, usda, true);
                break;
            }
            result.Add(replacement);
            i += taken;
        }
        return known ? string.Join(' ', result) : query;
    }

    private static readonly Dictionary<string, string> Usda = Build(
    [
        // Fruit
        ("apple", ["appel", "appels", "pomme", "pommes"]),
        ("banana", ["banaan", "bananen", "banane", "bananes"]),
        ("pear", ["peer", "peren", "poire", "poires"]),
        ("orange", ["sinaasappel", "sinaasappels", "appelsien", "appelsienen"]),
        ("strawberries", ["aardbei", "aardbeien", "fraise", "fraises"]),
        ("raspberries", ["framboos", "frambozen", "framboise", "framboises"]),
        ("blueberries", ["blauwe bes", "blauwe bessen", "bosbes", "bosbessen", "myrtille", "myrtilles"]),
        ("grape", ["druif", "druiven"]),
        ("pineapple", ["ananas"]),
        ("peach", ["perzik", "perziken", "peche", "peches"]),
        ("plum", ["pruim", "pruimen"]),
        ("cherries", ["kers", "kersen", "cerise", "cerises"]),
        ("lemon", ["citroen", "citroenen", "citron", "citrons"]),
        ("watermelon", ["watermeloen", "pasteque"]),
        ("avocado", ["avocat", "avocats"]),
        // Vegetables
        ("potato", ["aardappel", "aardappelen", "aardappels", "pomme de terre", "pommes de terre"]),
        ("sweet potato", ["zoete aardappel", "zoete aardappelen", "patate douce", "patates douces"]),
        ("tomato", ["tomaat", "tomaten", "tomate", "tomates"]),
        ("carrot", ["wortel", "wortelen", "wortels", "carotte", "carottes"]),
        ("onion", ["ui", "uien", "ajuin", "ajuinen", "oignon", "oignons"]),
        ("garlic", ["knoflook", "look", "ail"]),
        ("cucumber", ["komkommer", "komkommers", "concombre"]),
        ("lettuce", ["sla", "laitue"]),
        ("spinach", ["spinazie", "epinards"]),
        ("mushroom", ["champignon", "champignons"]),
        ("peppers sweet", ["poivron", "poivrons"]),
        ("broccoli", ["brocoli", "brocolis"]),
        ("cauliflower", ["bloemkool", "chou fleur"]),
        ("leek", ["prei", "poireau", "poireaux"]),
        ("brussels sprouts", ["spruitjes", "choux de bruxelles"]),
        ("asparagus", ["asperge", "asperges"]),
        ("zucchini", ["courgette", "courgettes"]),
        ("eggplant", ["aubergine", "aubergines"]),
        ("beet", ["biet", "bieten", "beetroot", "betterave"]),
        ("arugula", ["rucola", "rocket", "roquette"]),
        ("endive", ["witloof", "chicon", "chicons"]),
        ("peas green", ["erwt", "erwten", "doperwten", "petits pois"]),
        ("beans", ["boon", "bonen", "haricot", "haricots"]),
        ("beans snap green", ["sperziebonen", "prinsessenbonen", "boontjes", "haricots verts"]),
        ("lentil", ["linzen", "lentille", "lentilles"]),
        ("chickpea", ["kikkererwt", "kikkererwten", "pois chiches"]),
        ("corn sweet", ["mais", "sweetcorn"]),
        // Meat, fish, eggs
        ("chicken", ["kip", "poulet"]),
        ("chicken breast", ["kipfilet", "kippenborst", "blanc de poulet", "filet de poulet"]),
        ("turkey", ["kalkoen", "dinde"]),
        ("beef", ["rund", "rundvlees", "rundsvlees", "boeuf"]),
        ("ground beef", ["rundergehakt", "boeuf hache", "beef mince", "minced beef"]),
        ("pork", ["varken", "varkensvlees", "porc"]),
        ("bacon", ["spek"]),
        ("ham", ["hesp", "jambon"]),
        ("salmon", ["zalm", "saumon"]),
        ("tuna", ["tonijn", "thon"]),
        ("cod", ["kabeljauw", "cabillaud"]),
        ("shrimp", ["garnaal", "garnalen", "scampi", "crevette", "crevettes", "prawn", "prawns"]),
        ("egg", ["ei", "eieren", "eitje", "eitjes", "oeuf", "oeufs", "œuf", "œufs"]),
        // Dairy
        ("milk", ["melk", "lait"]),
        ("milk whole", ["volle melk", "lait entier"]),
        ("milk reduced fat", ["halfvolle melk", "lait demi ecreme", "semi skimmed milk"]),
        ("milk nonfat", ["magere melk", "lait ecreme", "skimmed milk"]),
        ("cheese", ["kaas", "fromage"]),
        ("butter", ["boter", "beurre"]),
        ("yogurt", ["yoghurt", "yaourt", "yoghourt"]),
        ("cream", ["room", "slagroom", "creme"]),
        // Grains, nuts, the rest
        ("bread", ["brood", "pain"]),
        ("rice", ["rijst", "riz"]),
        ("pasta", ["pates"]),
        ("oats", ["haver", "havermout", "avoine"]),
        ("oatmeal", ["porridge"]),
        ("flour wheat", ["bloem", "tarwebloem", "farine"]),
        ("nuts", ["noten", "noix"]),
        ("almond", ["amandel", "amandelen", "amande", "amandes"]),
        ("walnut", ["walnoot", "walnoten"]),
        ("hazelnut", ["hazelnoot", "hazelnoten", "noisette", "noisettes"]),
        ("peanut", ["pinda", "pindas", "arachide", "arachides", "cacahuete", "cacahuetes", "pinda's"]),
        ("peanut butter", ["pindakaas", "beurre de cacahuete"]),
        ("honey", ["honing", "miel"]),
        ("sugar", ["suiker", "sucre"]),
        ("olive oil", ["olijfolie", "huile d'olive"]),
        ("chocolate", ["chocolade", "chocolat"]),
        // How it's made
        ("raw", ["rauw", "rauwe", "cru", "crue", "crus"]),
        ("cooked", ["gekookt", "gekookte", "cuit", "cuite", "cuits"]),
    ]);

    private static Dictionary<string, string> Build(IEnumerable<(string Usda, string[] European)> rows)
    {
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (usda, european) in rows)
            foreach (var term in european)
                map.Add(string.Join(' ', FoodIdentity.Words(term)), usda);
        return map;
    }
}

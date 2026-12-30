using Bloom.Application.Nutrition;

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// Everyday foods in Dutch, French, German and British English, in the words USDA uses: its names are American English only.
/// Words that mean another food in English are left out ("raisin", "prune", "lard", "chips"). A word that is a food in one
/// language and another in the next ("paprika": bell pepper in Dutch and German, the spice in English and French) is listed
/// per language and only read in the language the person uses Bloom in (#265).
/// </summary>
public static class EuropeanFoodWords
{
    private const int LongestPhrase = 3;

    /// <summary>The words of a query, with the ones known here replaced. The food itself comes first, so ranking sees it lead.</summary>
    /// <param name="language">"nl", "fr", "de" or "en" (the app's language); null reads only the words that mean the same everywhere.</param>
    public static string ToUsda(string query, string? language = null)
    {
        var words = FoodIdentity.Words(query);
        var own = language is not null && ByLanguage.TryGetValue(language, out var map) ? map : null;
        var result = new List<string>();
        var known = false;
        for (var i = 0; i < words.Count;)
        {
            var taken = 1;
            var replacement = words[i];
            var found = false;
            for (var length = Math.Min(LongestPhrase, words.Count - i); length > 0 && !found; length--)
            {
                var phrase = string.Join(' ', words.Skip(i).Take(length));
                string? usda = null;
                if (own is not null && own.TryGetValue(phrase, out var specific)) usda = specific;
                else if (Usda.TryGetValue(phrase, out var general)) usda = general;
                if (usda is null) continue;
                (taken, replacement, found) = (length, usda, true);
            }
            if (!found && Compound(words[i]) is { } split) (replacement, found) = (split, true);
            // A plural that isn't listed ("kippen", "poulets", "Zwiebeln"): only in the languages that make plurals this way.
            if (!found && language is "nl" or "fr" or "de" && SingularOf(words[i], own) is { } single) (replacement, found) = (single, true);
            known |= found;
            result.Add(replacement);
            i += taken;
        }
        return known ? string.Join(' ', result) : query;
    }

    private const int MinVariantLength = 3;
    private const int MaxVariants = 8;

    /// <summary>
    /// Other words for the same food, to find your own foods saved under another language's name: what <see cref="ToUsda"/>
    /// makes of the text, and every word the table lists for that food ("chicken" → kip, poulet, hahnchen). Short words
    /// are left out: "ei" would find half the library.
    /// </summary>
    public static IReadOnlyList<string> Variants(string text, string? language = null)
    {
        var typed = string.Join(' ', FoodIdentity.Words(text));
        if (typed.Length == 0) return [];
        var usda = string.Join(' ', FoodIdentity.Words(ToUsda(text, language)));
        var variants = new List<string>();
        if (usda != typed) variants.Add(usda);
        var own = language is not null && ByLanguage.TryGetValue(language, out var map) ? map : null;
        variants.AddRange(Usda.Concat(own ?? [])
            .Where(p => p.Value == usda && p.Key.Length >= MinVariantLength && p.Key != typed)
            .Select(p => p.Key));
        return [.. variants.Distinct().Take(MaxVariants)];
    }

    /// <summary>
    /// A Dutch compound whose whole word isn't listed: the last part is the food, the first part says which
    /// (<i>kalkoen</i>+<i>filet</i> = turkey breast). Only these few heads; no general compound splitter.
    /// </summary>
    private static string? Compound(string word)
    {
        foreach (var (head, usdaHead) in Heads)
        {
            if (word.Length < head.Length + 3 || !word.EndsWith(head, StringComparison.Ordinal)) continue;
            if (!Usda.TryGetValue(word[..^head.Length], out var prefix)) continue;
            if (head == "filet") return prefix is "chicken" or "turkey" ? $"{prefix} breast" : null;
            return $"{usdaHead} {prefix}";
        }
        return null;
    }

    /// <summary>
    /// What a plural in Dutch, French or German would be called if its singular is a known word: "kippen" → kip, "poulets" →
    /// poulet, "boterhammen" → boterham (the doubled consonant of -en plurals drops), "Zwiebeln" → zwiebel.
    /// </summary>
    private static string? SingularOf(string word, Dictionary<string, string>? own)
    {
        if (word.Length < 4) return null;
        var candidates = new List<string>();
        foreach (var ending in new[] { "en", "es", "s", "n", "x" })
        {
            if (!word.EndsWith(ending, StringComparison.Ordinal) || word.Length - ending.Length < 2) continue;
            var stem = word[..^ending.Length];
            candidates.Add(stem);
            if (ending == "en" && stem.Length > 2 && stem[^1] == stem[^2]) candidates.Add(stem[..^1]);   // boterhammen, kippen
        }
        foreach (var candidate in candidates)
        {
            if (own is not null && own.TryGetValue(candidate, out var specific)) return specific;
            if (Usda.TryGetValue(candidate, out var general)) return general;
        }
        return null;
    }

    /// <summary>The compounds' last parts, longest first, with the word USDA uses.</summary>
    private static readonly (string Head, string Usda)[] Heads =
    [
        ("tomaten", "tomato"), ("yoghurt", "yogurt"), ("tomaat", "tomato"), ("filet", "breast"), ("brood", "bread"),
        ("kaas", "cheese"), ("melk", "milk"), ("sla", "lettuce"),
    ];

    /// <summary>Words only read in one language of the app.</summary>
    private static readonly Dictionary<string, Dictionary<string, string>> ByLanguage = new()
    {
        ["nl"] = Build([("peppers sweet", ["paprika", "paprikas"]), ("potato chips plain", ["chips"])]),
        ["de"] = Build([("peppers sweet", ["paprika", "paprikas"]), ("potato chips plain", ["chips"])]),
        ["fr"] = Build([("tea", ["the"]), ("potato chips plain", ["chips"])]),
    };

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
        ("milk skim", ["magere melk", "lait ecreme", "skimmed milk", "magermilch"]),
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
        // German, and the words people type most that were missing (#265)
        ("apple", ["apfel", "aepfel"]),
        ("pear", ["birne", "birnen"]),
        ("strawberries", ["erdbeere", "erdbeeren"]),
        ("raspberries", ["himbeere", "himbeeren"]),
        ("blueberries", ["heidelbeere", "heidelbeeren"]),
        ("grape", ["traube", "trauben"]),
        ("peach", ["pfirsich", "pfirsiche"]),
        ("plum", ["pflaume", "pflaumen"]),
        ("cherries", ["kirsche", "kirschen"]),
        ("lemon", ["zitrone", "zitronen"]),
        ("watermelon", ["wassermelone"]),
        ("potato", ["kartoffel", "kartoffeln"]),
        ("carrot", ["karotte", "karotten", "mohre", "mohren"]),
        ("onion", ["zwiebel", "zwiebeln"]),
        ("garlic", ["knoblauch"]),
        ("cucumber", ["gurke", "gurken"]),
        ("spinach", ["spinat"]),
        ("mushroom", ["pilz", "pilze"]),
        ("cauliflower", ["blumenkohl"]),
        ("leek", ["lauch"]),
        ("beet", ["rote bete"]),
        ("peas green", ["erbse", "erbsen"]),
        ("beans", ["bohne", "bohnen"]),
        ("lentil", ["linse"]),
        ("chickpea", ["kichererbse", "kichererbsen"]),
        ("radishes", ["radijs", "radijzen", "radis", "radieschen", "rettich"]),
        ("tomato grape", ["snoeptomaat", "snoeptomaten", "cherrytomaat", "cherrytomaten", "cherry tomaat", "cherry tomaten",
                          "tomate cerise", "tomates cerises", "kirschtomate", "kirschtomaten"]),
        ("chicken", ["hahnchen", "haehnchen", "huhn", "huhnchen"]),
        ("chicken breast", ["hahnchenbrust", "hahnchenfilet", "huhnerbrust", "huhnchenbrust"]),
        ("turkey", ["pute", "truthahn"]),
        ("turkey breast", ["kalkoenfilet", "putenbrust", "putenfilet", "filet de dinde", "blanc de dinde"]),
        ("beef", ["rindfleisch"]),
        ("ground beef", ["hackfleisch", "rinderhack", "gemischtes hack"]),
        ("pork", ["schweinefleisch"]),
        ("ham", ["schinken"]),
        ("salmon", ["lachs"]),
        ("tuna", ["thunfisch"]),
        ("shrimp", ["garnelen", "garnele"]),
        ("egg", ["eier"]),
        ("milk", ["milch"]),
        ("cheese", ["kase", "kaese"]),
        ("cheese cottage lowfat", ["witte kaas", "light witte kaas"]),
        ("yogurt", ["joghurt"]),
        ("cream", ["sahne"]),
        ("bread", ["brot"]),
        ("rice", ["reis"]),
        ("pasta", ["nudeln"]),
        ("oats", ["haferflocken", "hafer"]),
        ("flour wheat", ["mehl", "weizenmehl"]),
        ("nuts", ["nusse"]),
        ("almond", ["mandel", "mandeln"]),
        ("walnut", ["walnuss", "walnusse"]),
        ("hazelnut", ["haselnuss", "haselnusse"]),
        ("peanut", ["erdnuss", "erdnusse"]),
        ("peanut butter", ["erdnussbutter"]),
        ("honey", ["honig"]),
        ("sugar", ["zucker"]),
        ("olive oil", ["olivenol"]),
        ("chocolate", ["schokolade"]),
        // More everyday Dutch and French words (#265): fruit, vegetables, fish, cheese, bread and drinks
        ("kiwifruit", ["kiwi", "kiwis"]),
        ("melons", ["meloen", "meloenen", "melon"]),
        ("grapefruit", ["pompelmoes", "pamplemousse"]),
        ("lime", ["limoen", "limoenen"]),
        ("tangerines", ["mandarijn", "mandarijnen", "mandarine", "mandarines"]),
        ("figs", ["vijg", "vijgen", "figue", "figues"]),
        ("apricots", ["abrikoos", "abrikozen", "abricot", "abricots"]),
        ("blackberries", ["braam", "bramen", "mure", "mures"]),
        ("cranberries", ["veenbes", "veenbessen", "canneberge", "canneberges"]),
        ("pumpkin", ["pompoen", "pompoenen", "citrouille", "potiron"]),
        ("cabbage", ["kool", "witte kool", "chou", "chou blanc"]),
        ("cabbage red", ["rode kool", "chou rouge"]),
        ("kale", ["boerenkool", "chou frise"]),
        ("celery", ["selder", "selderij", "celeri"]),
        ("fennel", ["venkel", "fenouil"]),
        ("tomatoes", ["trostomaten", "trostomaat"]),
        ("beans kidney", ["kidneybonen", "kidneyboon", "haricots rouges"]),
        ("beans black", ["zwarte bonen", "haricots noirs"]),
        ("beans white", ["witte bonen", "haricots blancs"]),
        ("herring", ["haring", "hareng"]),
        ("mackerel", ["makreel", "maquereau"]),
        ("trout", ["forel", "truite"]),
        ("sardines", ["sardien", "sardienen", "sardine"]),
        ("mussels", ["mossel", "mosselen", "moules"]),
        ("crab", ["krab", "crabe"]),
        ("squid", ["inktvis", "calamar"]),
        ("ground beef", ["gehakt", "rundsgehakt", "hache", "viande hachee"]),
        ("sausage", ["worst", "worsten", "saucisse", "saucisses"]),
        ("cheese parmesan", ["parmezaan", "parmezaanse kaas", "parmigiano"]),
        ("cheese goat", ["fromage de chevre"]),
        ("cheese cream", ["roomkaas", "fromage frais"]),
        ("quark plain", ["kwark", "magere kwark", "plattekaas", "platte kaas", "magere platte kaas", "fromage blanc", "magerquark", "quark"]),
        ("yogurt greek", ["griekse yoghurt", "grieks yoghurt", "yaourt grec", "griechischer joghurt"]),
        ("bread whole wheat", ["volkorenbrood", "volkoren brood", "bruin brood", "pain complet", "vollkornbrot"]),
        ("bread white", ["wit brood", "witbrood", "pain blanc", "weissbrot"]),
        ("pancakes", ["pannenkoek", "pannenkoeken", "crepe", "crepes"]),
        ("tortillas", ["wrap", "wraps"]),
        ("noodles", ["noedels", "nouilles"]),
        ("potatoes french fried", ["friet", "frieten", "frietjes", "frites", "pommes frites"]),
        ("ice cream", ["ijs", "roomijs", "glace"]),
        ("cookies", ["koekje", "koekjes"]),
        ("jam", ["confituur", "confiture"]),
        ("chia seeds", ["chiazaad", "graines de chia"]),
        ("flaxseed", ["lijnzaad", "lijnzaden", "graines de lin"]),
        ("pumpkin seeds", ["pompoenpitten", "graines de courge"]),
        ("sunflower seeds", ["zonnebloempitten", "zonnebloempit", "graines de tournesol"]),
        ("cashew nuts", ["cashewnoot", "cashewnoten", "cajou", "noix de cajou"]),
        ("pistachio", ["pistache", "pistaches"]),
        ("soymilk", ["sojamelk", "lait de soja", "sojamilch"]),
        ("almond milk", ["amandelmelk", "lait d'amande", "mandelmilch"]),
        ("orange juice", ["sinaasappelsap", "jus d'orange", "orangensaft"]),
        ("apple juice", ["appelsap", "jus de pomme", "apfelsaft"]),
        ("soup", ["soep", "soupe", "suppe"]),
        ("soup tomato", ["tomatensoep", "soupe tomate", "tomatensuppe"]),
        ("bread french", ["stokbrood", "baguette"]),
        ("waffle", ["wafel", "wafels", "gaufre", "gaufres", "waffel", "waffeln"]),
        ("beef steak", ["biefstuk", "steak", "entrecote", "bifteck", "rindersteak"]),
        ("mayonnaise regular", ["mayonaise", "mayonnaise", "mayo"]),
        ("mustard", ["mosterd", "moutarde", "senf"]),
        ("olives", ["olijf", "olijven", "oliven"]),
        ("cheese mix grated", ["geraspte kaas", "gemalen kaas", "fromage rape", "geriebener kase"]),
        ("potato mashed", ["puree", "aardappelpuree", "puree de pommes de terre", "kartoffelpuree"]),
        ("lasagna with meat", ["lasagne", "lasagna"]),
        ("egg cooked scrambled", ["roerei", "roereieren", "oeufs brouilles", "ruhrei"]),
        ("egg cooked fried", ["gebakken ei", "gebakken eieren", "spiegelei", "spiegeleieren", "oeuf au plat"]),
        ("omelette plain", ["omelet", "omelette"]),
        // Drinks
        ("coffee", ["koffie", "cafe", "kaffee"]),
        ("tea", ["thee", "tee"]),
        ("beer", ["bier", "biere", "pintje"]),
        ("pilsner beer", ["pils", "pilsje", "pilsner"]),
        ("wine", ["wijn", "vin", "wein"]),
        ("wine red", ["rode wijn", "vin rouge", "rotwein"]),
        ("wine white", ["witte wijn", "vin blanc", "weisswein"]),
        ("wine rose", ["rose wijn", "vin rose", "rosewein"]),
        ("protein powder", ["eiwitpoeder", "proteinepoeder", "proteine poeder", "proteinpulver", "proteine en poudre"]),
        ("chocolate sprinkles", ["hagelslag", "chocoladehagelslag", "schokostreusel", "schokoladenstreusel"]),
        ("chocolate hazelnut spread", ["choco", "chocopasta", "chocoladepasta", "pate a tartiner"]),
        // Ready-made drinks and dishes of the survey foods (FNDDS): "coffee with milk" is a latte there.
        ("coffee latte", ["koffie melk", "koffie met melk", "koffie verkeerd", "cafe au lait", "cafe lait", "milchkaffee",
                          "kaffee milch", "latte macchiato"]),
        ("cheese sandwich", ["boterham kaas", "boterham met kaas", "kaasboterham", "tartine fromage", "kasebrot", "kasebrotchen"]),
        ("sandwich", ["boterham", "broodje", "tartine", "belegtes brot"]),
        ("chocolate milk", ["chocomelk", "chocolademelk", "lait chocolate", "lait au chocolat"]),
        // More everyday words: no dataset has Dutch names, so what isn't here isn't found in Dutch.
        ("beets raw", ["rode biet", "rode bieten"]),
        ("lamb", ["lamsvlees", "lammetje"]),
        ("duck", ["eend", "eendenborst"]),
        ("rabbit", ["konijn"]),
        ("lobster", ["kreeft"]),
        ("buttermilk", ["karnemelk", "babeurre"]),
        ("cheese goat", ["geitenkaas"]),
        ("dates", ["dadel", "dadels", "datteln"]),
        ("raisins", ["rozijn", "rozijnen", "rosinen"]),
        ("pie apple", ["appeltaart"]),
        ("salmon smoked", ["gerookte zalm", "saumon fume", "raucherlachs"]),
        ("anchovy", ["ansjovis"]),
        ("veal", ["kalfsvlees"]),
        ("roast beef", ["rosbief"]),
        ("chicken nuggets", ["kipnuggets"]),
        ("doughnut", ["donut", "donuts"]),
        ("hot dog", ["hotdog", "hotdogs"]),
        ("croquette", ["kroket", "kroketten"]),
        ("meatball", ["gehaktbal", "gehaktballen", "bitterbal", "bitterballen"]),
        ("fish stick", ["visstick", "vissticks"]),
        ("gyro", ["shoarma"]),
        ("egg roll", ["loempia", "loempias"]),
        ("rusk", ["beschuit", "beschuiten"]),
        ("rice cake", ["rijstwafel", "rijstwafels"]),
        ("roll white", ["pistolet", "pistolets"]),
        ("raisin bread", ["krentenbrood", "rozijnenbrood"]),
        ("gingerbread", ["peperkoek", "ontbijtkoek"]),
        ("speculoos", ["speculaas", "speculoos"]),
        ("cake", ["taart", "gateau"]),
        ("cheesecake", ["kaastaart", "cheesecake"]),
        ("candy", ["snoep", "snoepjes"]),
        ("candy gummy", ["winegums", "gummyberen"]),
        ("custard", ["vla", "vanillevla"]),
        ("rice pudding", ["rijstpap", "rijstebrij"]),
        ("semolina", ["griesmeel"]),
        ("cornstarch", ["maizena", "maiszetmeel"]),
        ("yeast", ["gist"]),
        ("coconut milk", ["kokosmelk"]),
        ("coconut oil", ["kokosolie"]),
        ("sunflower oil", ["zonnebloemolie"]),
        ("sesame seeds", ["sesamzaad"]),
        ("soy sauce", ["sojasaus"]),
        ("curry sauce", ["currysaus"]),
        ("tomato sauce", ["tomatensaus"]),
        ("bechamel sauce", ["bechamelsaus"]),
        ("vinegar", ["azijn", "essig"]),
        ("salt table", ["zout", "salz"]),
        ("pepper black", ["peper", "zwarte peper"]),
        ("cinnamon", ["kaneel", "zimt"]),
        ("ginger root", ["gember"]),
        ("lettuce lamb", ["veldsla"]),
        ("endive raw", ["andijvie"]),
        ("cabbage savoy", ["savooikool", "savooiekool"]),
        ("cabbage bok choy", ["paksoi"]),
        ("artichoke", ["artisjok", "artisjokken"]),
        ("parsnip", ["pastinaak", "pastinaken"]),
        ("celeriac", ["knolselder", "knolselderij"]),
        ("onion green", ["bosui", "lente ui", "lenteuitjes"]),
        ("shallot", ["sjalot", "sjalotten"]),
        ("snow peas", ["peultjes"]),
        ("broad beans", ["tuinbonen"]),
        ("beans brown", ["bruine bonen"]),
        ("beans white", ["witte bonen"]),
        ("pomegranate", ["granaatappel"]),
        ("passion fruit", ["passievrucht"]),
        ("papaya", ["papaja"]),
        ("currants red", ["rode bes", "rode bessen", "aalbessen"]),
        ("rhubarb", ["rabarber"]),
        ("apricot dried", ["gedroogde abrikoos", "gedroogde abrikozen"]),
        ("pecan", ["pecannoot", "pecannoten"]),
        ("brazil nuts", ["paranoot", "paranoten"]),
        ("hot chocolate", ["warme chocolademelk", "warme choco"]),
        ("soft drink", ["frisdrank"]),
        ("tea iced", ["ijsthee"]),
        ("energy drink", ["energiedrank"]),
        ("gin", ["jenever"]),
        ("soup vegetable", ["groentesoep"]),
        ("soup chicken", ["kippensoep"]),
        ("soup pea", ["erwtensoep"]),
        ("soup onion", ["uiensoep"]),
        ("sour cream", ["zure room"]),
        ("protein bar", ["proteinereep", "eiwitreep"]),
        ("granola bar", ["mueslireep", "granolareep"]),
        ("liver pate", ["leverpastei", "leverpate"]),
        ("steak tartare", ["filet americain"]),
        ("chicken salad", ["kipsalade"]),
        ("tuna salad", ["tonijnsalade"]),
        ("potato salad", ["aardappelsalade"]),
        ("french toast", ["wentelteefje", "wentelteefjes", "verloren brood"]),
        ("sausage smoked", ["rookworst"]),
        ("blood sausage", ["bloedworst"]),
        ("chicken thigh", ["kippendij", "kippendijen"]),
        ("chicken wing", ["kippenvleugel", "kippenvleugels"]),
        ("pork tenderloin", ["varkenshaas", "varkenshaasje"]),
        ("pork chop", ["karbonade", "varkenskotelet"]),
        ("sea bass", ["zeebaars"]),
        ("halibut", ["heilbot"]),
        ("haddock", ["schelvis"]),
        ("eel", ["paling"]),
        ("oysters", ["oester", "oesters"]),
        ("pumpkin", ["kurbis"]),
        ("sausage", ["wurst"]),
        ("oat flakes", ["haferflocken"]),
        // How it's made
        ("raw", ["rauw", "rauwe", "cru", "crue", "crus", "roh", "rohe"]),
        ("egg boiled", ["gekookt ei", "gekookte eieren", "gekookt eitje", "hardgekookt ei", "hardgekookte eieren", "oeuf dur", "oeufs durs", "gekochtes ei", "gekochte eier"]),
        ("cooked", ["gekookt", "gekookte", "cuit", "cuite", "cuits", "gekocht", "gekochte"]),
    ]);

    private static Dictionary<string, string> Build(IEnumerable<(string Usda, string[] European)> rows)
    {
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (usda, european) in rows)
            foreach (var term in european)
                map.TryAdd(string.Join(' ', FoodIdentity.Words(term)), usda);
        return map;
    }
}

namespace Bloom.Infrastructure.GenericFoods;

/// <summary>
/// A generic food's name in the person's language for the plain foods people eat every day: "Bananas, raw" is "Banaan, rauw"
/// in Dutch. Only a name whose every part is known is translated; "Chicken, broilers or fryers, breast" stays as USDA wrote it
/// rather than becoming half Dutch. Display only: the food keeps its id, and nothing is looked up by the translated name.
/// </summary>
public static class FoodNames
{
    /// <summary>The name in the language ("nl", "fr", "de"); the name as it is for English, an unknown language or a name not fully known.</summary>
    public static string Local(string name, string? language)
    {
        if (language is not ("nl" or "fr" or "de")) return name;
        var column = language switch { "nl" => 0, "fr" => 1, _ => 2 };
        var parts = name.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0 || !Heads.TryGetValue(parts[0].ToLowerInvariant(), out var head)) return name;
        var result = new List<string> { head[column] };
        foreach (var part in parts.Skip(1))
        {
            if (!Descriptors.TryGetValue(part.ToLowerInvariant(), out var word)) return name;
            if (word[column].Length > 0) result.Add(word[column]);
        }
        return string.Join(", ", result);
    }

    // Each row: the USDA name's first part (lower case), then Dutch, French, German.
    private static readonly Dictionary<string, string[]> Heads = new(StringComparer.Ordinal)
    {
        ["bananas"] = ["Banaan", "Banane", "Banane"],
        ["apples"] = ["Appel", "Pomme", "Apfel"],
        ["pears"] = ["Peer", "Poire", "Birne"],
        ["oranges"] = ["Sinaasappel", "Orange", "Orange"],
        ["strawberries"] = ["Aardbei", "Fraise", "Erdbeere"],
        ["raspberries"] = ["Framboos", "Framboise", "Himbeere"],
        ["blueberries"] = ["Bosbes", "Myrtille", "Heidelbeere"],
        ["grapes"] = ["Druif", "Raisin", "Traube"],
        ["pineapple"] = ["Ananas", "Ananas", "Ananas"],
        ["peaches"] = ["Perzik", "Pêche", "Pfirsich"],
        ["cherries"] = ["Kers", "Cerise", "Kirsche"],
        ["lemons"] = ["Citroen", "Citron", "Zitrone"],
        ["avocados"] = ["Avocado", "Avocat", "Avocado"],
        ["kiwifruit"] = ["Kiwi", "Kiwi", "Kiwi"],
        ["carrots"] = ["Wortel", "Carotte", "Karotte"],
        ["tomatoes"] = ["Tomaat", "Tomate", "Tomate"],
        ["onions"] = ["Ui", "Oignon", "Zwiebel"],
        ["cucumber"] = ["Komkommer", "Concombre", "Gurke"],
        ["spinach"] = ["Spinazie", "Épinards", "Spinat"],
        ["broccoli"] = ["Broccoli", "Brocoli", "Brokkoli"],
        ["cauliflower"] = ["Bloemkool", "Chou-fleur", "Blumenkohl"],
        ["mushrooms"] = ["Champignons", "Champignons", "Pilze"],
        ["peppers"] = ["Paprika", "Poivron", "Paprika"],
        ["potatoes"] = ["Aardappel", "Pomme de terre", "Kartoffel"],
        ["sweet potato"] = ["Zoete aardappel", "Patate douce", "Süßkartoffel"],
        ["rice"] = ["Rijst", "Riz", "Reis"],
        ["pasta"] = ["Pasta", "Pâtes", "Nudeln"],
        ["oats"] = ["Haver", "Avoine", "Hafer"],
        ["lentils"] = ["Linzen", "Lentilles", "Linsen"],
        ["chickpeas"] = ["Kikkererwten", "Pois chiches", "Kichererbsen"],
        ["egg"] = ["Ei", "Œuf", "Ei"],
        ["milk"] = ["Melk", "Lait", "Milch"],
        ["butter"] = ["Boter", "Beurre", "Butter"],
        ["salmon"] = ["Zalm", "Saumon", "Lachs"],
        ["almonds"] = ["Amandelen", "Amandes", "Mandeln"],
        ["walnuts"] = ["Walnoten", "Noix", "Walnüsse"],
        ["honey"] = ["Honing", "Miel", "Honig"],
    };

    private static readonly Dictionary<string, string[]> Descriptors = new(StringComparer.Ordinal)
    {
        ["raw"] = ["rauw", "cru", "roh"],
        ["cooked"] = ["gekookt", "cuit", "gekocht"],
        ["boiled"] = ["gekookt", "bouilli", "gekocht"],
        ["white"] = ["wit", "blanc", "weiß"],
        ["brown"] = ["bruin", "complet", "braun"],
        ["red"] = ["rood", "rouge", "rot"],
        ["green"] = ["groen", "vert", "grün"],
        ["yellow"] = ["geel", "jaune", "gelb"],
        ["sweet"] = ["", "", ""],   // "Peppers, sweet, red": the pepper is the sweet one anyway
    };
}

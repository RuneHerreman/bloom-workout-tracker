using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Bloom.Domain.Nutrition;

namespace Bloom.Application.Nutrition;

/// <summary>
/// Quick adds and imported entries as if they were foods, so what you keep typing counts in the picks and suggestions too.
/// One "food" per name; 100 g of it is what was logged the last time. Nothing is saved: the client logs it as a quick add
/// again (<see cref="FoodData.Source"/> is <see cref="Source"/>).
/// </summary>
internal static partial class QuickFoods
{
    public const string Source = "QuickAdd";
    /// <summary>What one time of it weighs here; only its share matters.</summary>
    public const decimal Grams = 100;
    private const string NoName = "Quick add";

    /// <summary>The same for every entry with this name, whatever its capitals and the note in brackets; null for a nameless one.</summary>
    public static Guid? IdOf(FoodEntry e)
    {
        if (!e.IsQuickAdd || e.IsWater || e.Name == NoName || e.Nutrients.Kcal <= 0) return null;
        var core = FoodIdentity.Of(Notes().Replace(e.Name, " ")).Core;
        if (core.Length == 0) return null;
        return new Guid(SHA256.HashData(Encoding.UTF8.GetBytes($"quick:{core}")).AsSpan(0, 16));
    }

    public static FoodData ToFood(Guid id, FoodEntry last) =>
        new(id, last.Name, last.Brand, last.Nutrients.ToData(), [], Source, null);

    /// <summary>A note in brackets: "mayonnaise (estimate, 20 g)".</summary>
    [GeneratedRegex(@"\([^)]*\)")]
    private static partial Regex Notes();
}

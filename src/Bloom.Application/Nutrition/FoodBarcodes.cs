using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <summary>Barcodes on your own foods: one food per barcode, and a scan finds yours before any food database.</summary>
internal static class FoodBarcodes
{
    /// <summary>Typed or scanned codes as barcodes; a wrong length or check digit is refused.</summary>
    public static List<Barcode> Parse(IReadOnlyList<string>? codes)
    {
        if (codes is null) return [];
        if (codes.Count > Food.MaxBarcodes)
            throw new InvalidNutritionException($"A food has at most {Food.MaxBarcodes} barcodes.");
        var result = new List<Barcode>();
        foreach (var code in codes)
        {
            if (!Barcode.TryCreate(code, out var barcode))
                throw new InvalidNutritionException($"{code?.Trim()} isn't a barcode: 6 to 14 digits, and a long one ends in its check digit.");
            if (!result.Contains(barcode)) result.Add(barcode);
        }
        return result;
    }

    /// <summary>
    /// Gives <paramref name="food"/> these barcodes. One already on another of your foods is refused (409) unless
    /// <paramref name="move"/>, which takes it off that food.
    /// </summary>
    public static async Task Set(IFoodRepository repo, UserId userId, Food food, IReadOnlyList<Barcode> barcodes, bool move, CancellationToken ct)
    {
        foreach (var barcode in barcodes)
        {
            var others = (await repo.ByBarcode(userId, barcode.Code, ct)).Where(f => f.Id != food.Id).ToList();
            if (others.Count == 0) continue;
            if (!move)
                throw new BarcodeTakenException($"{barcode.Display} is already on {others[0].Name}.", barcode.Display, others[0].Name);
            foreach (var other in others)
            {
                other.RemoveBarcode(barcode);
                await repo.Save(other);
            }
        }
        food.SetBarcodes(barcodes);
    }

    /// <summary>Your foods with this barcode, oldest first; none when the text isn't a valid barcode.</summary>
    public static async Task<IReadOnlyList<Food>> Own(IFoodRepository repo, UserId userId, string code, CancellationToken ct) =>
        Barcode.TryCreate(code, out var barcode) ? await repo.ByBarcode(userId, barcode.Code, ct) : [];
}

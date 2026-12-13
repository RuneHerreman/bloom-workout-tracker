using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Infrastructure.GenericFoods;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Bloom.Infrastructure.MealIdeas;

/// <summary>
/// Fills the meal ideas table from NHANES "Individual Foods" (DR1IFF .xpt, CDC public-use data) and USDA FNDDS survey
/// foods (FoodData Central JSON, CC0): `dotnet Bloom.Main.dll import-meal-ideas &lt;DR1IFF.xpt&gt; &lt;fndds.zip&gt;`.
/// Only aggregates are stored (frequent combinations with median grams), never a person's rows. Replaces the table.
/// </summary>
public sealed class MealIdeaImporter(DomainDbContext context, ILogger<MealIdeaImporter> logger)
{
    public const double MinShare = 0.002;
    public const int MaxFoods = 5;
    /// <summary>Plain water's food codes start with 94; it's in every other meal and no idea.</summary>
    private const long Water = 94;

    public async Task<int> Import(string xptPath, string fnddsPath, CancellationToken ct = default)
    {
        var foods = await FdcDataset.ReadByFoodCode(fnddsPath, ct);
        await using var xpt = File.OpenRead(xptPath);
        var ideas = Mine(XptReader.Read(xpt, "SEQN", "DR1_030Z", "DR1_020", "DR1IFDCD", "DR1IGRMS"), foods);

        await using var tx = await context.Database.BeginTransactionAsync(ct);
        await context.MealIdeas.ExecuteDeleteAsync(ct);
        context.MealIdeas.AddRange(ideas);
        await context.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        logger.LogInformation("Meal ideas imported | Count: {Count}", ideas.Count);
        return ideas.Count;
    }

    /// <summary>NHANES's eating occasion codes, English and Spanish names; drinks and the rest are left out.</summary>
    private static MealOccasion? OccasionOf(int code) => code switch
    {
        1 or 5 or 10 or 11 => MealOccasion.Breakfast,
        2 or 12 => MealOccasion.Lunch,
        3 or 4 or 14 => MealOccasion.Dinner,
        6 or 13 or 15 or 16 or 17 or 18 => MealOccasion.Snack,
        _ => null,
    };

    /// <summary>Rows of (person, occasion code, time, food code, grams) → the frequent combinations per occasion.</summary>
    public static IReadOnlyList<MealIdeaRow> Mine(IEnumerable<double[]> rows, IReadOnlyDictionary<long, GenericFood> foods)
    {
        var meals = rows
            .Where(r => r.All(double.IsFinite) && r[4] > 0 && foods.ContainsKey((long)r[3]) && (long)r[3] / 1_000_000 != Water)
            .GroupBy(r => (Person: r[0], Code: (int)r[1], Time: r[2]))
            .Select(g => (Occasion: OccasionOf(g.Key.Code),
                Foods: g.GroupBy(r => (long)r[3]).ToDictionary(f => f.Key, f => f.Sum(r => r[4]))))
            .Where(m => m.Occasion is not null);

        var result = new List<MealIdeaRow>();
        foreach (var group in meals.GroupBy(m => m.Occasion!.Value))
        {
            var baskets = group.Select(m => m.Foods).ToList();
            var min = Math.Max(2, (int)Math.Ceiling(baskets.Count * MinShare));
            var sets = FoodPairs.ClosedSets(
                baskets.Select(b => (IReadOnlyCollection<long>)[.. b.Keys]).ToList(), ids => ids.Count, min, MaxFoods);
            foreach (var set in sets)
            {
                var items = set.Items.Select(code =>
                {
                    var food = foods[code];
                    var grams = set.Baskets.Select(i => baskets[i][code]).Order().ElementAt(set.Baskets.Count / 2);
                    return new MealIdeaFood(food.Id, food.Name,
                        new NutrientsData(food.Kcal ?? 0, food.ProteinG ?? 0, food.CarbsG ?? 0, food.FatG ?? 0, food.FibreG, food.Other),
                        Math.Round((decimal)grams));
                }).Where(i => i.Grams > 0).ToList();
                if (items.Count < 2) continue;
                result.Add(new MealIdeaRow { Occasion = group.Key, Count = set.Support, Foods = JsonSerializer.Serialize(items) });
            }
        }
        return result;
    }
}

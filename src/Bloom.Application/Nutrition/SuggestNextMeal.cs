using System.Globalization;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;

namespace Bloom.Application.Nutrition;

/// <param name="QuickAdds">Quick adds take part too (<see cref="QuickFoods"/>); only for a client that logs them as quick adds.</param>
public sealed record SuggestNextMealInput(DateOnly Date, DateTimeOffset At, bool QuickAdds = false);

/// <summary>One of your foods, or a food of a meal idea that still has to be saved (<paramref name="Food"/> is null).</summary>
public sealed record SuggestionItemData(FoodData? Food, MealIdeaFood? Idea, decimal Grams);

/// <param name="Kind">"usual", "saved", "recipe", "again" (a meal you had lately, not a habit yet) or "idea".</param>
/// <param name="Factor">How many times the usual amounts.</param>
/// <param name="Last">The last day you had it; null when you never did.</param>
public sealed record MealSuggestionData(
    string Kind, string Title, string Reason, double Factor, NutrientsData Totals, IReadOnlyList<SuggestionItemData> Items, DateOnly? Last = null);

/// <param name="Budget">What the next meal can hold; null when there's nothing to suggest for.</param>
public sealed record SuggestNextMealOutput(NutrientsData? Budget, IReadOnlyList<MealSuggestionData> Suggestions);

/// <summary>Meals of your own (and, on a cold start, common ones) scaled to what the next meal can hold (#181, #183).</summary>
public class SuggestNextMeal(IUnitOfWork uow, ICurrentUser currentUser, ITrainingDaysQuery trainingDays, IMealIdeas ideas)
    : IUseCase<SuggestNextMealInput, SuggestNextMealOutput>
{
    public const int Count = 3;
    public const double FitWeight = 0.6;
    public const double FamiliarityWeight = 0.4;
    /// <summary>How far back a meal you had once is worth offering again.</summary>
    public const int AgainDays = 30;
    /// <summary>Less than this is a bite, not a meal to offer again.</summary>
    public const double MinAgainKcal = 150;

    private sealed record Candidate(string Kind, string? Name, IReadOnlyList<SuggestionItemData> Items);

    public async Task<SuggestNextMealOutput> Execute(SuggestNextMealInput input, CancellationToken ct = default)
    {
        var none = new SuggestNextMealOutput(null, []);
        var plan = (await new GetNextMeal(uow, currentUser, trainingDays).Execute(new GetNextMealInput(input.Date, input.At), ct)).Plan;
        if (plan is null || plan.Meals.Count == 0) return none;
        var quick = input.QuickAdds ? new Dictionary<Guid, FoodData>() : null;
        var baskets = await FoodHistory.Baskets(uow, currentUser, input.Date, input.At.Offset, ct, quick);
        if (baskets is null) return none;

        var targets = await uow.Repo<INutritionTargetsRepository>().ForUser(currentUser.UserId, ct);
        var target = (await TrainingDayTargets.ForDays(uow, trainingDays, currentUser.UserId, targets, input.Date, input.Date, ct))(input.Date)!;
        var dayTarget = new Macros(target.Kcal, target.ProteinG, target.CarbsG, target.FatG);
        var meal = plan.Meals[0];
        var budget = new Macros(meal.Kcal, meal.ProteinG, meal.CarbsG, meal.FatG);
        var minute = (int)meal.Time.TimeOfDay.TotalMinutes;
        var occasion = OccasionAt(minute, meal.Snack);
        var word = occasion.ToString().ToLowerInvariant();

        var saved = await uow.Repo<ISavedMealRepository>().ForUser(currentUser.UserId, ct);
        var sets = FoodPairs.UsualSets(baskets);
        var foods = await FoodHistory.Foods(uow, currentUser,
            baskets.SelectMany(b => b.Foods.Keys)
                .Concat(saved.SelectMany(s => s.Items).Where(i => i.FoodId is not null).Select(i => i.FoodId!.Value.Value)), ct, quick);

        SuggestionItemData Item(Guid id, decimal grams) => new(foods[id], null, grams);
        // Saved meals first: of two with the same foods the one with a name stays.
        var candidates = saved
            .Where(s => s.Items.All(i => i.FoodId is { } f && foods.ContainsKey(f.Value) && i.Grams is not null))
            .Select(s => new Candidate("saved", s.Name, s.Items.Select(i => Item(i.FoodId!.Value.Value, i.Grams!.Value)).ToList()))
            .Concat(sets.Where(s => s.Foods.All(f => foods.ContainsKey(f.Food)))
                .Select(s => new Candidate("usual", null, s.Foods.Select(f => Item(f.Food, f.Grams)).ToList())))
            .Concat(baskets.SelectMany(b => b.Foods)
                .Where(f => foods.TryGetValue(f.Key, out var food) && food.Recipe is not null)
                .GroupBy(f => f.Key)
                .Select(g => new Candidate("recipe", foods[g.Key].Name, [Item(g.Key, g.Last().Value)])))
            // Lately, around this time: with few habits in the log these are still your own meals.
            .Concat(baskets.Where(b => b.Day < input.Date && b.Day >= input.Date.AddDays(-AgainDays) && EatingPattern.Around(b.Minute, minute)
                    && b.Foods.Count <= FoodPairs.MaxSetSize && b.Foods.Keys.All(foods.ContainsKey)
                    && b.Foods.Sum(f => (double)(foods[f.Key].Per100G.Kcal * f.Value / 100)) >= MinAgainKcal)
                .OrderByDescending(b => b.Day)
                .Select(b => new Candidate("again", null, b.Foods.Select(f => Item(f.Key, f.Value)).ToList())))
            .DistinctBy(c => string.Join(',', c.Items.Select(i => i.Food!.Id).Order()))
            .ToList();

        bool Holds(Basket b, Candidate c) => c.Items.All(i => b.Foods.ContainsKey(i.Food!.Id));
        candidates = candidates.Where(c => !baskets.Any(b => b.Day == input.Date && Holds(b, c))).ToList();

        var often = candidates.ToDictionary(c => c, c => baskets
            .Where(b => EatingPattern.Around(b.Minute, minute) && Holds(b, c)).Select(b => b.Day).Distinct().Sum(d => Habit.Weight(d, input.Date)));
        // Something you only ever have at another time of day fits the numbers, not the moment: no pasta for breakfast.
        candidates.RemoveAll(c => often[c] <= 0 && baskets.Any(b => Holds(b, c)));
        DateOnly? LastTime(Candidate c) => c.Kind == "idea" ? null : baskets.Where(b => Holds(b, c)).Select(b => (DateOnly?)b.Day).Max();
        var most = often.Count > 0 ? often.Values.Max() : 0;

        var ranked = candidates.Select(c => (Candidate: c, Familiarity: most > 0 ? often[c] / most : 0)).ToList();
        if (await MealIdeasOn())
            ranked.AddRange((await ideas.For(occasion, ct))
                .Select(i => (new Candidate("idea", null, i.Foods.Select(f => new SuggestionItemData(null, f, f.Grams)).ToList()), 0.0)));

        var best = ranked
            .Select(r => (r.Candidate, Fitted: MealFit.Fit(r.Candidate.Items.Select(Fit).ToList(), budget, dayTarget), r.Familiarity))
            // OrderBy is stable: on a tie your own meals stay ahead of ideas.
            .OrderByDescending(r => FitWeight * r.Fitted.Fit + FamiliarityWeight * r.Familiarity)
            .ToList();
        // Three different meals: not one again with a food more or less.
        var picked = new List<(Candidate Candidate, FittedMeal Fitted, double Familiarity)>();
        foreach (var r in best)
            if (picked.Count < Count && !picked.Any(p => Alike(p.Candidate, r.Candidate))) picked.Add(r);
        var suggestions = picked.Select(r => Data(r.Candidate, r.Fitted, word, LastTime(r.Candidate))).ToList();
        return new SuggestNextMealOutput(new NutrientsData(meal.Kcal, meal.ProteinG, meal.CarbsG, meal.FatG), suggestions);
    }

    private async Task<bool> MealIdeasOn() =>
        (await uow.Repo<IUserRepository>().ById(currentUser.UserId)).Value.Preferences.MealIdeas;

    private static FitItem Fit(SuggestionItemData i) => new(
        i.Food?.Per100G ?? i.Idea!.Per100G, (double)i.Grams,
        i.Food is { Servings.Count: > 0 } f ? (double)f.Servings[0].Grams : null);

    /// <summary>Whether one meal's foods are all in the other.</summary>
    private static bool Alike(Candidate a, Candidate b)
    {
        static HashSet<string> Keys(Candidate c) => c.Items.Select(i => i.Food?.Id.ToString() ?? i.Idea!.ExternalId).ToHashSet();
        var (x, y) = (Keys(a), Keys(b));
        return x.IsSubsetOf(y) || y.IsSubsetOf(x);
    }

    public static MealOccasion OccasionAt(int minute, bool snack) =>
        snack ? MealOccasion.Snack
        : (minute / 60) switch
        {
            >= 4 and < 11 => MealOccasion.Breakfast,
            >= 11 and < 15 => MealOccasion.Lunch,
            >= 17 and < 22 => MealOccasion.Dinner,
            _ => MealOccasion.Snack,
        };

    private static MealSuggestionData Data(Candidate c, FittedMeal fitted, string word, DateOnly? last)
    {
        var title = c.Kind switch
        {
            "idea" => $"Idea · common {word}",
            "usual" => $"Your usual {word}",
            "again" => $"A {word} you had lately",
            _ => c.Name!,
        };
        var size = fitted.Factor >= 1.05 ? "a bit bigger" : fitted.Factor <= 0.95 ? "a bit smaller" : "as usual";
        var factor = Math.Round(fitted.Factor, 1);
        var reason = string.Create(CultureInfo.InvariantCulture,
            $"{title}, {size} ({factor}×): {Math.Round(fitted.Totals.Kcal)} kcal, {Math.Round(fitted.Totals.Protein)} g protein");
        return new MealSuggestionData(c.Kind, title, reason, factor,
            new NutrientsData((int)Math.Round(fitted.Totals.Kcal), (decimal)Math.Round(fitted.Totals.Protein, 1),
                (decimal)Math.Round(fitted.Totals.Carbs, 1), (decimal)Math.Round(fitted.Totals.Fat, 1)),
            c.Items.Zip(fitted.Grams, (i, g) => i with { Grams = (decimal)Math.Round(g, 1) }).ToList(), last);
    }
}

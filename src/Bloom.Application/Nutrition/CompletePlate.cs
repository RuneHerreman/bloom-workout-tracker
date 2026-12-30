using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

public sealed record PlateFood(Guid FoodId, decimal Grams);

public sealed record CompletePlateInput(DateOnly Date, DateTimeOffset At, IReadOnlyList<PlateFood> Plate);

/// <param name="Macro">The macro that moves most: "protein", "carbs", "fat" or "kcal".</param>
/// <param name="Amount">How much of it this adds (g, or kcal).</param>
public sealed record PlateOfferData(FoodData Food, decimal Grams, string Macro, int Amount);

public sealed record CompletePlateOutput(IReadOnlyList<PlateOfferData> Offers);

/// <summary>The one food of yours, at the right amount, that would close the plate's gap (#182).</summary>
public class CompletePlate(IUnitOfWork uow, ICurrentUser currentUser, ITrainingDaysQuery trainingDays)
    : IUseCase<CompletePlateInput, CompletePlateOutput>
{
    public const int Count = 3;
    public const double CloseEnough = 0.10;
    public const double MinCut = 0.25;

    public async Task<CompletePlateOutput> Execute(CompletePlateInput input, CancellationToken ct = default)
    {
        var none = new CompletePlateOutput([]);
        if (input.Plate.Count > GetFoodsGoingWith.MaxPlate) throw new InvalidNutritionException($"At most {GetFoodsGoingWith.MaxPlate} foods.");
        if (input.Plate.Any(p => p.Grams is <= 0 or > 10_000)) throw new InvalidNutritionException("An amount is between 0 and 10 000 grams.");
        var plan = (await new GetNextMeal(uow, currentUser, trainingDays).Execute(new GetNextMealInput(input.Date, input.At), ct)).Plan;
        if (plan is null || plan.Meals.Count == 0 || input.Plate.Count == 0) return none;
        var found = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!found.Value.Preferences.FoodSuggestions) return none;

        var targets = await uow.Repo<INutritionTargetsRepository>().ForUser(currentUser.UserId, ct);
        var target = (await TrainingDayTargets.ForDays(uow, trainingDays, currentUser.UserId, targets, input.Date, input.Date, ct))(input.Date)!;
        var meal = plan.Meals[0];
        var budget = new Macros(meal.Kcal, meal.ProteinG, meal.CarbsG, meal.FatG);
        var scale = MealFit.Scale(budget, new Macros(target.Kcal, target.ProteinG, target.CarbsG, target.FatG));

        var onPlate = await FoodHistory.Foods(uow, currentUser, input.Plate.Select(p => p.FoodId), ct);
        var gap = budget - input.Plate.Where(p => onPlate.ContainsKey(p.FoodId))
            .Aggregate(default(Macros), (sum, p) => sum + Macros.Of(onPlate[p.FoodId].Per100G, (double)p.Grams));
        var error = MealFit.Error(gap, scale);
        if (error < CloseEnough || gap.Kcal < 0) return none;

        var plate = input.Plate.Select(p => p.FoodId).ToHashSet();
        var together = (await FoodHistory.Baskets(uow, currentUser, input.Date, input.At.Offset, ct) ?? [])
            .Where(b => b.Foods.Keys.Any(plate.Contains)).SelectMany(b => b.Foods.Keys).ToHashSet();
        var recent = (await new GetRecentFoods(uow, currentUser).Execute(new GetRecentFoodsInput(input.Date, input.At.UtcDateTime), ct)).Foods;
        var offers = recent
            .Where(r => input.Plate.All(p => p.FoodId != r.Food.Id))
            .Select(r =>
            {
                var item = new FitItem(r.Food.Per100G, (double)r.Grams, r.Food.Servings.Count > 0 ? (double)r.Food.Servings[0].Grams : null);
                var grams = MealFit.Complement(item, gap, scale);
                var added = Macros.Of(r.Food.Per100G, grams);
                return (r.Food, Grams: grams, Added: added, Cut: 1 - MealFit.Error(gap - added, scale) / error, r.TimesAround, r.TimesLogged);
            })
            .Where(o => o.Grams > 0 && o.Cut >= MinCut)
            // Something you eat with this or at this hour, before what only has the right macros.
            .OrderByDescending(o => together.Contains(o.Food.Id) || o.TimesAround > 0)
            .ThenByDescending(o => o.Cut).ThenByDescending(o => o.TimesAround).ThenByDescending(o => o.TimesLogged)
            .Take(Count)
            .Select(o => Offer(o.Food, o.Grams, o.Added, gap, scale))
            .ToList();
        return new CompletePlateOutput(offers);
    }

    private static PlateOfferData Offer(FoodData food, double grams, Macros added, Macros gap, Macros scale)
    {
        // How much of each macro's gap this closes, relative to the meal's budget.
        static double Closes(double gap, double add, double scale) => (Math.Abs(gap) - Math.Abs(gap - add)) / scale;
        var best = new[]
        {
            ("protein", added.Protein, Closes(gap.Protein, added.Protein, scale.Protein)),
            ("carbs", added.Carbs, Closes(gap.Carbs, added.Carbs, scale.Carbs)),
            ("fat", added.Fat, Closes(gap.Fat, added.Fat, scale.Fat)),
            ("kcal", added.Kcal, Closes(gap.Kcal, added.Kcal, scale.Kcal) / 2),
        }.MaxBy(m => m.Item3);
        return new PlateOfferData(food, (decimal)grams, best.Item1, (int)Math.Round(best.Item2));
    }
}

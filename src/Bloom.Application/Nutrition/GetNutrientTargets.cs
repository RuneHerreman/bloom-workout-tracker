using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Body;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Nutrition;

/// <param name="Date">The client's date: whose targets (yours from that day, or the reference values for then).</param>
public sealed record GetNutrientTargetsInput(DateOnly Date);

/// <param name="Targets">Null when Nutrition or Nutrient targets is switched off.</param>
public sealed record GetNutrientTargetsOutput(NutrientTargetsData? Targets);

/// <summary>
/// The goal and limit of every nutrient besides energy and the macros on a day: your own where you set one, the
/// reference value for your age, sex, weight and calorie target otherwise.
/// </summary>
public class GetNutrientTargets(IUnitOfWork uow, ICurrentUser currentUser) : IUseCase<GetNutrientTargetsInput, GetNutrientTargetsOutput>
{
    public async Task<GetNutrientTargetsOutput> Execute(GetNutrientTargetsInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.Date);
        var user = await NutrientTargetsResolver.User(uow, currentUser.UserId);
        if (!user.Preferences.NutritionModule || !user.Preferences.NutrientTargets)
            return new GetNutrientTargetsOutput(null);
        var targets = await uow.Repo<INutritionTargetsRepository>().ForUser(user.Id, ct);
        return new GetNutrientTargetsOutput(await NutrientTargetsResolver.Resolve(uow, user, targets?.On(input.Date), input.Date, ct));
    }
}

/// <summary>Reference values plus your own targets, for one day.</summary>
internal static class NutrientTargetsResolver
{
    /// <summary>How far back weigh-ins count for the weight the per-kg values use.</summary>
    private const int WeightDays = 60;

    public static async Task<User> User(IUnitOfWork uow, UserId id)
    {
        var found = await uow.Repo<IUserRepository>().ById(id);
        return found.HasValue ? found.Value : throw new UserNotFoundException($"User not found | Id: {id.Value}");
    }

    public static async Task<NutrientTargetsData> Resolve(IUnitOfWork uow, User user, DailyTargets? daily, DateOnly date, CancellationToken ct)
    {
        var weighIns = await uow.Repo<IBodyMeasurementRepository>().ForUser(user.Id, date.AddDays(-WeightDays), date, ct);
        var trend = WeightTrend.Trend(weighIns.Select(w => new WeighIn(WeighIn.DayIndex(w.Date), (double)w.WeightKg)));
        var weight = trend.Count > 0 ? trend[^1] : (double)user.Weight;
        var age = date.Year - user.BirthDate.Year - (date < user.BirthDate.AddYears(date.Year - user.BirthDate.Year) ? 1 : 0);
        var reference = NutrientReference.For(new ReferenceProfile(age, user.Sex, weight > 0 ? weight : null, daily?.Kcal));
        var own = (daily?.Nutrients ?? []).ToDictionary(n => n.Key, StringComparer.Ordinal);

        var rows = new List<NutrientTargetData>();
        foreach (var nutrient in NutrientCatalog.All.Where(n => NutrientOverride.CanOverride(n.Key)))
        {
            var refValue = reference.GetValueOrDefault(nutrient.Key);
            if (own.TryGetValue(nutrient.Key, out var o))
                rows.Add(o.Off
                    ? new(nutrient.Key, null, null, "Off", null, refValue?.Min, refValue?.Max)
                    : new(nutrient.Key, o.Min, o.Max, "Custom", "Your own", refValue?.Min, refValue?.Max));
            else if (refValue is not null)
                rows.Add(new(nutrient.Key, refValue.Min, refValue.Max, "Reference", refValue.Basis, refValue.Min, refValue.Max));
        }
        return new NutrientTargetsData(date, rows, user.Sex is null, daily is not null);
    }
}

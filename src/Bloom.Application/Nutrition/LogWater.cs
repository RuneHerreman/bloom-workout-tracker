using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="Ml">Millilitres drunk, added to the day.</param>
/// <param name="ClientId">Made up by the client; sending it again returns the entry already logged.</param>
public sealed record LogWaterInput(DateOnly Date, int Ml, Guid? ClientId = null);

/// <param name="Water">The day's water after this drink (the same answer as <see cref="GetWaterDay"/>).</param>
public sealed record LogWaterOutput(FoodEntryData Entry, WaterDayData Water);

/// <summary>
/// Logs a drink of plain water without searching for it: the same entry the food search makes when "Water" is picked
/// (the user's copy of <see cref="Food.DrinkingWaterId"/>, made on first use). Added to the day, never replacing it.
/// </summary>
public class LogWater(IUnitOfWork uow, ICurrentUser currentUser, ILogger<LogWater> logger) : IUseCase<LogWaterInput, LogWaterOutput>
{
    public async Task<LogWaterOutput> Execute(LogWaterInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.Date);
        NutritionInput.Grams(input.Ml);
        var userId = currentUser.UserId;
        var found = await uow.Repo<IUserRepository>().ById(userId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {userId.Value}");
        var prefs = found.Value.Preferences;
        if (!prefs.NutritionModule || !prefs.WaterTracking) throw new InvalidNutritionException("Water tracking is off.");

        var foods = uow.Repo<IFoodRepository>();
        var water = await foods.ByExternalId(userId, FoodSource.Generic, Food.DrinkingWaterId, ct);
        if (water is null)
        {
            var candidate = DrinkingWater.Candidate;
            var per100G = Nutrients.Create(0, 0, 0, 0, null, new Dictionary<string, decimal> { [NutrientCatalog.Water] = 100 });
            water = Food.Create(userId, candidate.Name, null, per100G,
                candidate.Portions!.Select(p => ServingSize.Create(p.Name, p.Grams)).ToList(), FoodSource.Generic, Food.DrinkingWaterId);
            await foods.Save(water);
        }

        var days = uow.Repo<IFoodDayRepository>();
        var day = await days.OnDate(userId, input.Date, ct) ?? FoodDay.Create(userId, input.Date);
        var entry = day.LogFood(input.ClientId, water, input.Ml);
        await days.Save(day);
        await uow.Do(ct);

        logger.LogInformation("Water logged | User: {UserId} - Date: {Date} - Ml: {Ml}", userId, input.Date, input.Ml);
        var legacy = await uow.Repo<IWaterDayRepository>().OnDate(userId, input.Date, ct);
        return new LogWaterOutput(entry.ToData(), new WaterDayData(input.Date, day.WaterMl + (legacy?.Ml ?? 0), prefs.WaterGoalMl));
    }
}

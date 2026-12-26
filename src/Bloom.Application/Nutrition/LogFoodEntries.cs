using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <summary>One thing on the plate: a food and an amount, or a quick add (see <see cref="LogFoodEntryInput"/>).</summary>
public sealed record FoodEntryItem(
    Guid? FoodId = null,
    decimal? Grams = null,
    string? ServingName = null,
    decimal? ServingCount = null,
    string? Name = null,
    NutrientsData? Nutrients = null);

/// <param name="ClientId">Made up by the client; the <c>i</c>th item gets <see cref="FoodLogging.ItemClientId"/>, so a replay logs nothing twice.</param>
/// <param name="LoggedAt">When it was eaten; now when left out.</param>
public sealed record LogFoodEntriesInput(DateOnly Date, IReadOnlyList<FoodEntryItem> Items, Guid? ClientId = null, DateTime? LoggedAt = null);

public sealed record LogFoodEntriesOutput(IReadOnlyList<FoodEntryData> Entries, FoodDayData Day);

/// <summary>
/// Logs a whole plate in one go: every item or none (one save), so the day never shows half a meal.
/// </summary>
public class LogFoodEntries(IUnitOfWork uow, ICurrentUser currentUser, ILogger<LogFoodEntries> logger)
    : IUseCase<LogFoodEntriesInput, LogFoodEntriesOutput>
{
    public const int MaxItems = 30;

    public async Task<LogFoodEntriesOutput> Execute(LogFoodEntriesInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.Date);
        if (input.Items.Count == 0) throw new InvalidNutritionException("Put something on the plate first.");
        if (input.Items.Count > MaxItems) throw new InvalidNutritionException($"Log at most {MaxItems} foods at once.");
        var userId = currentUser.UserId;

        var days = uow.Repo<IFoodDayRepository>();
        var foods = uow.Repo<IFoodRepository>();
        var day = await days.OnDate(userId, input.Date, ct) ?? FoodDay.Create(userId, input.Date);
        var at = NutritionInput.LoggedAt(day, input.LoggedAt);

        var logged = new List<FoodEntry>(input.Items.Count);
        for (var i = 0; i < input.Items.Count; i++)
            logged.Add(await FoodLogging.LogItem(foods, currentUser, day, FoodLogging.ItemClientId(input.ClientId, i), input.Items[i], at, ct));

        await days.Save(day);
        await ExpenditureSync.MarkStale(uow, userId, ct);
        await uow.Do(ct);

        logger.LogInformation("Food entries logged | User: {UserId} - Date: {Date} - Count: {Count}", userId, input.Date, logged.Count);
        return new LogFoodEntriesOutput(logged.Select(e => e.ToData()).ToList(), day.ToData());
    }
}

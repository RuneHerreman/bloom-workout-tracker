using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <param name="EntryIds">Copy only these entries of the day; null or empty copies the whole day.</param>
/// <param name="ClientId">Made up by the client; sending the same id again copies nothing twice.</param>
public sealed record CopyFoodEntriesInput(DateOnly FromDate, DateOnly ToDate, IReadOnlyList<Guid>? EntryIds = null, Guid? ClientId = null);

/// <param name="Entries">The entries the copy made, in order.</param>
public sealed record CopyFoodEntriesOutput(IReadOnlyList<FoodEntryData> Entries, FoodDayData Day);

/// <summary>
/// Copies entries (or a whole day) to another date. Each copy is a new entry with the food's current values (those of
/// the original when the food is gone); the day copied from doesn't change.
/// </summary>
public class CopyFoodEntries(IUnitOfWork uow, ICurrentUser currentUser, ILogger<CopyFoodEntries> logger)
    : IUseCase<CopyFoodEntriesInput, CopyFoodEntriesOutput>
{
    public async Task<CopyFoodEntriesOutput> Execute(CopyFoodEntriesInput input, CancellationToken ct = default)
    {
        NutritionInput.FoodDate(input.FromDate);
        NutritionInput.FoodDate(input.ToDate);
        var userId = currentUser.UserId;

        var days = uow.Repo<IFoodDayRepository>();
        var from = await days.OnDate(userId, input.FromDate, ct);
        var picked = NutritionInput.Picked(from, input.EntryIds);
        var items = picked.Select(MealItem.From).ToList();
        if (items.Count == 0) throw new InvalidNutritionException("There's nothing logged there to copy.");

        var foods = await FoodLogging.CurrentFoods(uow.Repo<IFoodRepository>(), userId, items.Select(i => i.FoodId), ct);
        var to = input.ToDate == input.FromDate ? from! : await days.OnDate(userId, input.ToDate, ct) ?? FoodDay.Create(userId, input.ToDate);
        // Copies keep their time of day (entries logged on another day than their own, before #120, go in at now).
        var shift = TimeSpan.FromDays(input.ToDate.DayNumber - input.FromDate.DayNumber);
        DateTime? At(int i) => picked[i].LoggedAt + shift is var t && to.IsTimeOnDay(t) ? t : null;
        var copied = FoodLogging.LogItems(to, input.ClientId, items, foods, At);

        await days.Save(to);
        await ExpenditureSync.MarkStale(uow, userId, ct);
        await uow.Do(ct);

        logger.LogInformation("Food entries copied | User: {UserId} - From: {From} - To: {To} - Count: {Count}",
            userId, input.FromDate, input.ToDate, copied.Count);
        return new CopyFoodEntriesOutput(copied.Select(e => e.ToData()).ToList(), to.ToData());
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Nutrition;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

public sealed record DeleteFoodEntryInput(DateOnly Date, Guid EntryId);

public sealed record DeleteFoodEntryOutput(FoodDayData Day);

/// <summary>Removes an entry from a day. The day itself stays (with its complete/incomplete mark), even when empty.</summary>
public class DeleteFoodEntry(IUnitOfWork uow, ICurrentUser currentUser, ILogger<DeleteFoodEntry> logger)
    : IUseCase<DeleteFoodEntryInput, DeleteFoodEntryOutput>
{
    public async Task<DeleteFoodEntryOutput> Execute(DeleteFoodEntryInput input, CancellationToken ct = default)
    {
        var days = uow.Repo<IFoodDayRepository>();
        var (day, entryId) = await OwnEntry.Load(days, currentUser, input.Date, input.EntryId, ct);
        day.Remove(entryId);
        await days.Save(day);
        await ExpenditureSync.MarkStale(uow, currentUser.UserId, ct);
        await uow.Do(ct);

        logger.LogInformation("Food entry deleted | User: {UserId} - Date: {Date} - Entry: {EntryId}", currentUser.UserId, input.Date, entryId);
        return new DeleteFoodEntryOutput(day.ToData());
    }
}

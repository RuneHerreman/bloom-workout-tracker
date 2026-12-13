using Bloom.Application.Contracts.Ports;
using Bloom.Application.Health;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <summary>One thing eaten, pushed by a script, shortcut or bridge app.</summary>
/// <param name="LoggedAt">With the client's UTC offset: the day it lands on is the local date it says.</param>
public sealed record FoodEntryRecordInput(
    string? Source, string? ExternalId, DateTimeOffset LoggedAt, string? Name,
    decimal Kcal, decimal ProteinG, decimal CarbsG, decimal FatG, decimal? FibreG = null, string? Amount = null);

public sealed record IngestFoodEntriesInput(IReadOnlyList<FoodEntryRecordInput> Records);

public sealed record IngestFoodEntriesOutput(HealthIngestOutput Result);

/// <summary>
/// Adds a batch of food entries as quick adds (#131). Pushing the same (source, externalId) again updates the entry,
/// also when it moved to another day. Invalid records are reported by index and the rest is stored.
/// </summary>
public class IngestFoodEntries(IUnitOfWork uow, ICurrentUser currentUser, ILogger<IngestFoodEntries> logger)
    : IUseCase<IngestFoodEntriesInput, IngestFoodEntriesOutput>
{
    public const string DefaultSource = "Ingest";

    public async Task<IngestFoodEntriesOutput> Execute(IngestFoodEntriesInput input, CancellationToken ct = default)
    {
        HealthIngest.EnsureBatchSize(input.Records.Count);
        var userId = currentUser.UserId;
        var user = await uow.Repo<IUserRepository>().ById(userId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {userId.Value}");
        if (!user.Value.Preferences.NutritionModule)
            throw new NutritionModuleOffException("Nutrition is switched off in your settings. Turn it on to send food to Bloom.");

        var repo = uow.Repo<IFoodDayRepository>();
        // shortcut: reads every food day to find earlier pushes; give entries their own key index when that gets slow.
        var days = (await repo.ForUser(userId, NutritionInput.EarliestAllowedDate, DateOnly.MaxValue, ct)).ToDictionary(d => d.Date);
        var pushedOn = days.Values
            .SelectMany(d => d.Entries.Where(e => e.ExternalId is not null).Select(e => (Key: (e.Source!, e.ExternalId!), Day: d)))
            .ToDictionary(p => p.Key, p => p.Day);

        int created = 0, updated = 0;
        var failures = new List<HealthIngestFailure>();
        var touched = new HashSet<FoodDay>();
        for (var i = 0; i < input.Records.Count; i++)
        {
            var r = input.Records[i];
            var externalId = r.ExternalId?.Trim();
            try
            {
                if (string.IsNullOrEmpty(externalId) || externalId.Length > FoodEntry.MaxExternalIdLength)
                    throw new InvalidNutritionException($"externalId is required, at most {FoodEntry.MaxExternalIdLength} characters.");
                var source = string.IsNullOrWhiteSpace(r.Source) ? DefaultSource : r.Source.Trim();
                if (source.Length > FoodEntry.MaxSourceLength)
                    throw new InvalidNutritionException($"A source is at most {FoodEntry.MaxSourceLength} characters.");
                if (string.IsNullOrWhiteSpace(r.Name))
                    throw new InvalidNutritionException("name is required.");
                NutritionInput.QuickName(r.Name);
                if (r.Amount?.Trim().Length > FoodEntry.MaxAmountTextLength)
                    throw new InvalidNutritionException($"An amount is at most {FoodEntry.MaxAmountTextLength} characters.");
                var nutrients = NutritionInput.Nutrients(new NutrientsData(r.Kcal, r.ProteinG, r.CarbsG, r.FatG, r.FibreG), per100G: false);
                var date = DateOnly.FromDateTime(r.LoggedAt.DateTime);
                NutritionInput.FoodDate(date);

                var key = (source, externalId);
                var day = days.TryGetValue(date, out var found) ? found : FoodDay.Create(userId, date);
                var earlier = pushedOn.GetValueOrDefault(key);
                var isNew = day.Push(source, externalId, r.Name, nutrients, r.LoggedAt.UtcDateTime, r.Amount);
                if (earlier is not null && earlier != day)
                {
                    earlier.Remove(earlier.Pushed(source, externalId)!.Id);
                    touched.Add(earlier);
                    isNew = false;
                }
                days[date] = day;
                pushedOn[key] = day;
                touched.Add(day);
                if (isNew) created++;
                else updated++;
            }
            catch (Exception ex) when (ex is ArgumentException or BloomGeneralException)
            {
                failures.Add(new HealthIngestFailure(i, externalId, ex.Message));
            }
        }

        if (touched.Count > 0)
        {
            foreach (var day in touched) await repo.Save(day);
            await ExpenditureSync.MarkStale(uow, userId, ct);
            await uow.Do(ct);
        }
        logger.LogInformation("Food entries ingested | User: {UserId} - Created: {Created} - Updated: {Updated} - Failed: {Failed}",
            userId, created, updated, failures.Count);
        return new IngestFoodEntriesOutput(new HealthIngestOutput(created, updated, 0, failures));
    }
}

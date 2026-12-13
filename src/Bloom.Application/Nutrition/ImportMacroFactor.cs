using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Body;
using Bloom.Domain.Imports;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Nutrition;

/// <summary>One food from the export, with its time (UTC) and totals for the amount eaten.</summary>
/// <param name="Grams">How much was eaten, with <paramref name="ServingName"/> × <paramref name="ServingCount"/> when it was logged in servings.</param>
public sealed record ImportFoodInput(
    string Name, DateTime LoggedAt, decimal Kcal, decimal ProteinG, decimal CarbsG, decimal FatG, decimal? FibreG = null,
    decimal? Grams = null, string? ServingName = null, decimal? ServingCount = null,
    IReadOnlyDictionary<string, decimal>? Other = null);

/// <summary>Everything the export has for one day of the food log.</summary>
public sealed record ImportFoodDayInput(DateOnly Date, List<ImportFoodInput> Entries);

public sealed record ImportWeightInput(DateOnly Date, decimal WeightKg);

public sealed record ImportExpenditureInput(DateOnly Date, int Kcal);

/// <param name="FileName">Shown in the import history.</param>
public sealed record ImportMacroFactorInput(
    string? FileName,
    List<ImportFoodDayInput>? Food = null,
    List<ImportWeightInput>? Weights = null,
    List<ImportExpenditureInput>? Expenditure = null
);

/// <param name="Skipped">Days left as they were: logged in Bloom (food) or not from MacroFactor (weight).</param>
public sealed record ImportCounts(int Added, int Updated, int Skipped);

/// <param name="Kind">"food", "weight" or "expenditure".</param>
public sealed record ImportDayFailure(DateOnly Date, string Kind, string Reason);

/// <param name="FoodEntries">Entries now on the imported food days.</param>
/// <param name="BatchId">The import in the history, for undo (null when nothing changed).</param>
public sealed record ImportMacroFactorOutput(
    Guid? BatchId,
    ImportCounts FoodDays,
    int FoodEntries,
    ImportCounts Weights,
    int ExpenditureDays,
    IReadOnlyList<ImportDayFailure> Failures
);

/// <summary>
/// Imports a MacroFactor export (#68): its food log, scale weights and expenditure estimates, as one undoable import.
/// Importing a newer export updates the days the last one added instead of adding them again: a day's imported food is
/// replaced, a MacroFactor weigh-in takes the new weight, an imported estimate the new value. What you logged in Bloom
/// yourself is never touched: those food days and weigh-ins are skipped. A day that can't be imported is reported on
/// its own instead of failing the file. Refused while Nutrition is switched off.
/// </summary>
public class ImportMacroFactor(IUnitOfWork uow, ICurrentUser currentUser, ILogger<ImportMacroFactor> logger)
    : IUseCase<ImportMacroFactorInput, ImportMacroFactorOutput>
{
    /// <summary>Daily logs for over 25 years.</summary>
    public const int MaxDays = 10_000;
    public const string EntryName = "MacroFactor";

    public async Task<ImportMacroFactorOutput> Execute(ImportMacroFactorInput input, CancellationToken ct = default)
    {
        var food = input.Food ?? [];
        var weights = input.Weights ?? [];
        var expenditure = input.Expenditure ?? [];
        if (food.Count > MaxDays || weights.Count > MaxDays || expenditure.Count > MaxDays)
            throw new InvalidNutritionException($"An import holds at most {MaxDays} days of each kind.");

        var userId = currentUser.UserId;
        var userRepo = uow.Repo<IUserRepository>();
        var found = await userRepo.ById(userId);
        if (!found.HasValue) throw new UserNotFoundException($"User not found | Id: {userId}");
        var user = found.Value;
        if (!user.Preferences.NutritionModule)
            throw new NutritionModuleOffException("Nutrition is switched off in your settings. Turn it on to import MacroFactor data.");

        var failures = new List<ImportDayFailure>();
        var (foodCounts, foodDates, entryIds) = await ImportFood(userId, food, failures, ct);
        var (weightCounts, weightIds) = await ImportWeights(user, weights, failures, ct);
        var expenditureDates = await ImportExpenditure(userId, expenditure, failures, foodDates.Count + weightIds.Count > 0, ct);

        ImportBatch? batch = null;
        if (entryIds.Count > 0 || weightIds.Count > 0 || expenditureDates.Count > 0 || foodDates.Count > 0)
        {
            batch = ImportBatch.Create(userId, input.FileName, [], [], [], weightIds);
            batch.AddNutrition(foodDates, entryIds, expenditureDates);
            await uow.Repo<IImportBatchRepository>().Save(batch);
            await uow.Do(ct);
        }

        logger.LogInformation(
            "MacroFactor import | User: {UserId} - Food days: {FoodAdded}+{FoodUpdated} (skipped {FoodSkipped}), Weights: {WeightsAdded}+{WeightsUpdated}, Expenditure days: {Expenditure}, Failed: {Failed}",
            userId, foodCounts.Added, foodCounts.Updated, foodCounts.Skipped, weightCounts.Added, weightCounts.Updated, expenditureDates.Count, failures.Count);

        return new ImportMacroFactorOutput(batch?.Id.Value, foodCounts, entryIds.Count, weightCounts, expenditureDates.Count, failures);
    }

    private async Task<(ImportCounts Counts, List<DateOnly> Dates, List<Guid> EntryIds)> ImportFood(
        UserId userId, List<ImportFoodDayInput> days, List<ImportDayFailure> failures, CancellationToken ct)
    {
        var repo = uow.Repo<IFoodDayRepository>();
        var dates = new List<DateOnly>();
        var entryIds = new List<Guid>();
        int added = 0, updated = 0, skipped = 0;

        foreach (var d in days.GroupBy(d => d.Date).Select(g => new ImportFoodDayInput(g.Key, g.SelectMany(x => x.Entries).ToList())).OrderBy(d => d.Date))
        {
            if (!InRange(d.Date)) { failures.Add(new(d.Date, "food", "The date is outside the range Bloom accepts.")); continue; }
            if (d.Entries.Count == 0) continue;

            List<ImportedFoodEntry> entries;
            try
            {
                entries = d.Entries.Select(e => new ImportedFoodEntry(
                    Name(e.Name),
                    NutritionInput.Nutrients(new NutrientsData(e.Kcal, e.ProteinG, e.CarbsG, e.FatG, e.FibreG, e.Other), per100G: false),
                    DateTime.SpecifyKind(e.LoggedAt, e.LoggedAt.Kind == DateTimeKind.Unspecified ? DateTimeKind.Utc : e.LoggedAt.Kind).ToUniversalTime(),
                    e.Grams, e.ServingName, e.ServingCount
                )).ToList();
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidNutritionException)
            {
                failures.Add(new(d.Date, "food", ex.Message));
                continue;
            }

            var day = await repo.OnDate(userId, d.Date, ct);
            if (day is { HasOwnEntries: true }) { skipped++; continue; }
            var wasImported = day is { IsEmpty: false };
            day ??= FoodDay.Create(userId, d.Date);
            try
            {
                var put = day.ReplaceImported(entries);
                entryIds.AddRange(put.Select(e => e.Id.Value));
            }
            catch (ArgumentException ex)
            {
                failures.Add(new(d.Date, "food", ex.Message));
                continue;
            }
            await repo.Save(day);
            dates.Add(d.Date);
            if (wasImported) updated++; else added++;
        }
        return (new ImportCounts(added, updated, skipped), dates, entryIds);
    }

    private async Task<(ImportCounts Counts, List<Guid> Ids)> ImportWeights(User user, List<ImportWeightInput> weights, List<ImportDayFailure> failures, CancellationToken ct)
    {
        var repo = uow.Repo<IBodyMeasurementRepository>();
        var existing = (await repo.ForUser(user.Id, ct: ct)).ToDictionary(m => m.Date);
        var latestBefore = existing.Count > 0 ? existing.Values.Max(m => m.Date) : (DateOnly?)null;
        var ids = new List<Guid>();
        int added = 0, updated = 0, skipped = 0;
        BodyMeasurement? newest = null;

        foreach (var w in weights.GroupBy(w => w.Date).Select(g => g.First()).OrderBy(w => w.Date))
        {
            if (!InRange(w.Date)) { failures.Add(new(w.Date, "weight", "The date is outside the range Bloom accepts.")); continue; }
            if (!BodyMeasurement.IsValidWeight(w.WeightKg))
            {
                failures.Add(new(w.Date, "weight", $"Weight must be between {BodyMeasurement.MinWeightKg:0} and {BodyMeasurement.MaxWeightKg:0} kg."));
                continue;
            }

            BodyMeasurement entry;
            if (existing.TryGetValue(w.Date, out var there))
            {
                // A weigh-in you made (or another import) stays; only MacroFactor's own day follows the newer export.
                if (there.Source != BodyMeasurementSource.MacroFactor) { skipped++; continue; }
                if (there.WeightKg == w.WeightKg) { ids.Add(there.Id.Value); continue; }
                there.Update(w.WeightKg, there.BodyFatPct);
                entry = there;
                updated++;
            }
            else
            {
                entry = BodyMeasurement.Create(user.Id, w.Date, w.WeightKg, null, BodyMeasurementSource.MacroFactor);
                existing[w.Date] = entry;
                added++;
            }
            await repo.Save(entry);
            ids.Add(entry.Id.Value);
            if (newest is null || entry.Date > newest.Date) newest = entry;
        }

        // The newest weigh-in sets the profile's current weight.
        if (newest is not null && (latestBefore is null || newest.Date >= latestBefore))
        {
            user.SyncWeight(newest.WeightKg);
            await uow.Repo<IUserRepository>().Save(user);
        }
        return (new ImportCounts(added, updated, skipped), ids);
    }

    /// <summary>Stores the estimates, and marks Bloom's own estimate for a recalculation (it can start from these).</summary>
    private async Task<List<DateOnly>> ImportExpenditure(UserId userId, List<ImportExpenditureInput> days, List<ImportDayFailure> failures, bool otherDataChanged, CancellationToken ct)
    {
        var values = new List<ImportedExpenditure>();
        foreach (var d in days.GroupBy(d => d.Date).Select(g => g.First()))
        {
            if (!InRange(d.Date)) { failures.Add(new(d.Date, "expenditure", "The date is outside the range Bloom accepts.")); continue; }
            try { values.Add(ImportedExpenditure.Create(d.Date, d.Kcal)); }
            catch (ArgumentException ex) { failures.Add(new(d.Date, "expenditure", ex.Message)); }
        }
        if (values.Count == 0 && !otherDataChanged) return [];

        var repo = uow.Repo<IExpenditureHistoryRepository>();
        var history = await repo.ForUser(userId, ct) ?? ExpenditureHistory.Create(userId);
        history.SetImported(values);
        history.MarkStale();
        await repo.Save(history);
        return values.Select(v => v.Date).Order().ToList();
    }

    private static bool InRange(DateOnly date) => date >= NutritionInput.EarliestAllowedDate && date <= NutritionInput.LatestAllowedDate();

    private static string Name(string name)
    {
        var n = string.IsNullOrWhiteSpace(name) ? EntryName : name.Trim();
        return n.Length > FoodEntry.MaxNameLength ? n[..FoodEntry.MaxNameLength] : n;
    }
}

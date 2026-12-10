using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Nutrition;
using Bloom.Domain.Body;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.LoggedWorkouts;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;
using UnitTests.Application.WorkoutTemplates;

namespace UnitTests.Application.Nutrition;

/// <summary>Importing a MacroFactor export (#68): food log, scale weights and expenditure, undoable.</summary>
public sealed class MacroFactorImportTests : ApplicationTestBase
{
    private static readonly DateOnly Day1 = new(2026, 11, 2);
    private static readonly DateOnly Day2 = Day1.AddDays(1);

    private async Task<User> SeedUser(bool nutrition = true)
    {
        var user = User.Create("mf@example.com", "maxfischer", "hash", "Max", "Fischer", 82m, 180, 3, new DateOnly(1993, 2, 2));
        if (!nutrition) user.UpdatePreferences(new PreferenceChanges { NutritionModule = false });
        await UserRepository.Save(user);
        return user;
    }

    private ImportMacroFactor UseCase(User user) => new(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<ImportMacroFactor>());

    private UndoImportBatch Undo(User user) => new(UnitOfWork, StubCurrentUser.With(user.Id),
        new MockFindLoggedWorkoutsQuery([]), new MockFindWorkoutTemplatesQuery([]), CreateLogger<UndoImportBatch>());

    private static ImportFoodInput Food(string name, decimal kcal, int hour = 8, decimal? grams = 100, string? serving = null, decimal? count = null) =>
        new(name, new DateTime(2026, 11, 2, hour, 0, 0, DateTimeKind.Utc), kcal, 10, 20, 5, 2, grams, serving, count);

    private static ImportMacroFactorInput Export(
        IEnumerable<ImportFoodDayInput>? food = null, IEnumerable<ImportWeightInput>? weights = null, IEnumerable<ImportExpenditureInput>? expenditure = null) =>
        new("MacroFactor-20261206.xlsx", food?.ToList(), weights?.ToList(), expenditure?.ToList());

    [Fact]
    public async Task AnExport_ShouldStoreFoodWeightAndExpenditure_AsOneImport()
    {
        var user = await SeedUser();

        var output = await UseCase(user).Execute(Export(
            [new(Day1, [Food("Skyr", 291, 8, 470), Food("Granola", 140, 8, 30, "serving", 2)]), new(Day2, [Food("Penne", 429, 12, 120)])],
            [new(Day1, 80.4m), new(Day2, 80.1m)],
            [new(Day1, 2279), new(Day2, 2301)]));

        Assert.Equal(new ImportCounts(2, 0, 0), output.FoodDays);
        Assert.Equal(3, output.FoodEntries);
        Assert.Equal(new ImportCounts(2, 0, 0), output.Weights);
        Assert.Equal(2, output.ExpenditureDays);
        Assert.Empty(output.Failures);

        var day = (await FoodDayRepository.OnDate(user.Id, Day1))!;
        Assert.All(day.Entries, e => Assert.True(e.Imported));
        Assert.Equal(431, day.Totals.Kcal);
        var granola = day.Entries.Single(e => e.Name == "Granola");
        Assert.Equal((30m, "serving", 2m), (granola.Grams!.Value, granola.ServingName, granola.ServingCount!.Value));

        var weighIns = await BodyMeasurementRepository.ForUser(user.Id);
        Assert.All(weighIns, w => Assert.Equal(BodyMeasurementSource.MacroFactor, w.Source));
        Assert.Equal(80.1m, (await UserRepository.ById(user.Id)).Value.Weight);

        var history = (await ExpenditureHistoryRepository.ForUser(user.Id))!;
        Assert.Equal([2279, 2301], history.Imported.Select(d => d.Kcal));
        Assert.True(history.IsStale); // Bloom's own estimate is worked out again with the new food and weights

        var batch = (await ImportBatchRepository.ForUser(user.Id)).Single();
        Assert.Equal(output.BatchId, batch.Id.Value);
        Assert.Equal([Day1, Day2], batch.FoodDates);
        Assert.Equal(3, batch.FoodEntryIds.Count);
        Assert.Equal(2, batch.BodyMeasurementIds.Count);
        Assert.Equal([Day1, Day2], batch.ExpenditureDates);
    }

    [Fact]
    public async Task ANewerExport_ShouldUpdateTheOverlappingDays_NotAddThemAgain()
    {
        var user = await SeedUser();
        await UseCase(user).Execute(Export([new(Day1, [Food("Skyr", 291), Food("Granola", 140)])], [new(Day1, 80.4m)], [new(Day1, 2279)]));

        var output = await UseCase(user).Execute(Export(
            [new(Day1, [Food("Skyr", 291), Food("Granola", 140), Food("Apple", 52, 15)]), new(Day2, [Food("Penne", 429)])],
            [new(Day1, 80.2m), new(Day2, 80m)],
            [new(Day1, 2250), new(Day2, 2290)]));

        Assert.Equal(new ImportCounts(1, 1, 0), output.FoodDays);
        Assert.Equal(new ImportCounts(1, 1, 0), output.Weights);
        Assert.Equal(3, (await FoodDayRepository.OnDate(user.Id, Day1))!.Entries.Count);
        var weighIns = await BodyMeasurementRepository.ForUser(user.Id);
        Assert.Equal([80.2m, 80m], weighIns.Select(w => w.WeightKg));
        Assert.Equal([2250, 2290], (await ExpenditureHistoryRepository.ForUser(user.Id))!.Imported.Select(d => d.Kcal));
    }

    [Fact]
    public async Task WhatYouLoggedInBloom_ShouldBeLeftAlone()
    {
        var user = await SeedUser();
        var own = FoodDay.Create(user.Id, Day1);
        own.QuickAdd(null, "Lunch", Nutrients.Create(700, 30, 80, 20));
        await FoodDayRepository.Save(own);
        await BodyMeasurementRepository.Save(BodyMeasurement.Create(user.Id, Day1, 79m, null, BodyMeasurementSource.Manual));

        var output = await UseCase(user).Execute(Export([new(Day1, [Food("Skyr", 291)])], [new(Day1, 85m)]));

        Assert.Equal(new ImportCounts(0, 0, 1), output.FoodDays);
        Assert.Equal(new ImportCounts(0, 0, 1), output.Weights);
        Assert.Equal("Lunch", (await FoodDayRepository.OnDate(user.Id, Day1))!.Entries.Single().Name);
        Assert.Equal(79m, (await BodyMeasurementRepository.ForUser(user.Id)).Single().WeightKg);
    }

    [Fact]
    public async Task ABadDay_ShouldBeReportedOnItsOwn()
    {
        var user = await SeedUser();

        var output = await UseCase(user).Execute(Export(
            [new(Day1, [Food("Broken", -5)]), new(Day2, [Food("Penne", 429)])],
            [new(Day1, 5m)],
            [new(Day1, 50)]));

        Assert.Equal(new ImportCounts(1, 0, 0), output.FoodDays);
        Assert.Equal(["expenditure", "food", "weight"], output.Failures.Select(f => f.Kind).Order());
        Assert.All(output.Failures, f => Assert.Equal(Day1, f.Date));
    }

    [Fact]
    public async Task WithNutritionOff_ShouldRefuse_AndKeepWhatIsThere()
    {
        var user = await SeedUser(nutrition: false);

        await Assert.ThrowsAsync<NutritionModuleOffException>(() => UseCase(user).Execute(Export([new(Day1, [Food("Skyr", 291)])])));
        Assert.Null(await FoodDayRepository.OnDate(user.Id, Day1));
        Assert.Empty(await ImportBatchRepository.ForUser(user.Id));
    }

    [Fact]
    public async Task UndoingTheImport_ShouldPutTheEstimateBackOnTheFormula()
    {
        var user = await SeedUser();
        var own = FoodDay.Create(user.Id, Day1);
        own.QuickAdd(null, "Lunch", Nutrients.Create(700, 30, 80, 20));
        await FoodDayRepository.Save(own);
        var output = await UseCase(user).Execute(Export(expenditure: [new(Day1, 2900)]));
        var history = (await ExpenditureHistoryRepository.ForUser(user.Id))!;
        Task<GetExpenditureOutput> Get() => new GetExpenditure(UnitOfWork, StubCurrentUser.With(user.Id)).Execute(new GetExpenditureInput(Day1, 1));

        var before = (await Get()).Expenditure!;
        Assert.Equal((2900, "Imported", (int?)2900), (before.Kcal, before.Quality, before.Weeks[0].ImportedKcal));

        history.Replace([], DateTime.UtcNow); // calculated since
        await Undo(user).Execute(new UndoImportBatchInput(output.BatchId!.Value));

        var after = (await Get()).Expenditure!;
        Assert.True(history.IsStale);
        Assert.Equal((after.FormulaKcal, "Formula", (int?)null), (after.Kcal, after.Quality, after.Weeks[0].ImportedKcal));
    }

    [Fact]
    public async Task Undo_ShouldRemoveWhatTheImportAdded_AndKeepYourOwnEntries()
    {
        var user = await SeedUser();
        var output = await UseCase(user).Execute(Export(
            [new(Day1, [Food("Skyr", 291)]), new(Day2, [Food("Penne", 429)])],
            [new(Day1, 80.4m)],
            [new(Day1, 2279)]));
        // Logged in Bloom after the import, on an imported day.
        var day2 = (await FoodDayRepository.OnDate(user.Id, Day2))!;
        day2.QuickAdd(null, "Snack", Nutrients.Create(150, 5, 20, 5));
        await FoodDayRepository.Save(day2);

        var undone = await Undo(user).Execute(new UndoImportBatchInput(output.BatchId!.Value));

        Assert.Equal((2, 1, 1), (undone.FoodEntries, undone.BodyEntries, undone.ExpenditureDays));
        Assert.Null(await FoodDayRepository.OnDate(user.Id, Day1));
        Assert.Equal("Snack", (await FoodDayRepository.OnDate(user.Id, Day2))!.Entries.Single().Name);
        Assert.Empty(await BodyMeasurementRepository.ForUser(user.Id));
        Assert.Empty((await ExpenditureHistoryRepository.ForUser(user.Id))!.Imported);

        var summary = (await new ListImportBatches(UnitOfWork, StubCurrentUser.With(user.Id)).Execute(new ListImportBatchesInput())).Imports.Single();
        Assert.Equal((2, 1, 1), (summary.FoodDays, summary.BodyEntries, summary.ExpenditureDays));
        Assert.NotNull(summary.UndoneAt);
    }

    [Fact]
    public void ImportedEntries_ReplaceEachOther_ButNeverYourOwn()
    {
        var owner = Bloom.Domain.Shared.EntityId.New<UserId>();
        var day = FoodDay.Create(owner, Day1);
        day.ReplaceImported([new("Skyr", Nutrients.Create(291, 52, 19, 1), DateTime.UtcNow)]);
        day.ReplaceImported([new("Penne", Nutrients.Create(429, 15, 90, 2), DateTime.UtcNow), new("Sauce", Nutrients.Create(322, 5, 20, 24), DateTime.UtcNow)]);

        Assert.Equal(["Penne", "Sauce"], day.Entries.Select(e => e.Name).Order());
        day.QuickAdd(null, "Snack", Nutrients.Create(100, 1, 1, 1));
        Assert.Throws<InvalidOperationException>(() => day.ReplaceImported([new("Skyr", Nutrients.Create(291, 52, 19, 1), DateTime.UtcNow)]));
    }

    [Fact]
    public void ImportedExpenditure_IsKeptApartFromBloomsOwnEstimates()
    {
        var history = ExpenditureHistory.Create(Bloom.Domain.Shared.EntityId.New<UserId>());
        history.SetImported([ImportedExpenditure.Create(Day1, 2279)]);
        history.Replace([ExpenditureEstimate.Create(Day1, 2400, EstimateQuality.Medium)], DateTime.UtcNow);

        Assert.Equal(2279, history.Imported.Single().Kcal);
        Assert.Equal(2400, history.On(Day1)!.Kcal);
    }
}

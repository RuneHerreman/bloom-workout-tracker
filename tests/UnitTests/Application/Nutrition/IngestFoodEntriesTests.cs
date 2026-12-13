using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>Food pushed through the ingest API (#131).</summary>
public sealed class IngestFoodEntriesTests : ApplicationTestBase
{
    private async Task<User> SeedUser(PreferenceChanges? changes = null)
    {
        var user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
        if (changes is not null) user.UpdatePreferences(changes);
        await UserRepository.Save(user);
        return user;
    }

    private static FoodEntryRecordInput Record(string id, decimal kcal, string at = "2026-03-02T00:30:00+02:00") =>
        new("watch", id, DateTimeOffset.Parse(at, System.Globalization.CultureInfo.InvariantCulture), "Toast", kcal, 8, 30, 4, Amount: "2 slices");

    private Task<IngestFoodEntriesOutput> Push(User user, params FoodEntryRecordInput[] records) =>
        new IngestFoodEntries(UnitOfWork, StubCurrentUser.With(user.Id), CreateLogger<IngestFoodEntries>())
            .Execute(new IngestFoodEntriesInput(records));

    private Task<IReadOnlyList<FoodDay>> Days(User user) =>
        FoodDayRepository.ForUser(user.Id, new DateOnly(2026, 1, 1), new DateOnly(2026, 12, 31));

    [Fact]
    public async Task An_entry_lands_on_its_local_day_and_a_second_push_updates_it()
    {
        var user = await SeedUser();
        await Push(user, Record("a", 200));
        var again = await Push(user, Record("a", 250));

        Assert.Equal((0, 1), (again.Result.Created, again.Result.Updated));
        var day = Assert.Single(await Days(user));
        Assert.Equal(new DateOnly(2026, 3, 2), day.Date);
        var entry = Assert.Single(day.Entries);
        Assert.Equal((250m, "watch", "2 slices"), (entry.Nutrients.Kcal, entry.Source, entry.AmountText));
        Assert.False(entry.Imported);
    }

    [Fact]
    public async Task A_push_that_moved_to_another_day_leaves_the_old_one()
    {
        var user = await SeedUser();
        await Push(user, Record("a", 200));
        var moved = await Push(user, Record("a", 200, "2026-03-05T12:00:00+01:00"));

        Assert.Equal(1, moved.Result.Updated);
        var entries = (await Days(user)).SelectMany(d => d.Entries.Select(e => d.Date));
        Assert.Equal([new DateOnly(2026, 3, 5)], entries);
    }

    [Fact]
    public async Task A_bad_record_is_reported_and_the_rest_is_stored()
    {
        var user = await SeedUser();
        var output = await Push(user, Record("a", 200), Record("b", -1), Record("c", 100));

        Assert.Equal(2, output.Result.Created);
        Assert.Equal((1, "b"), Assert.Single(output.Result.Failures) is var f ? (f.Index, f.ExternalId) : default);
    }

    [Fact]
    public async Task Refused_while_nutrition_is_off()
    {
        var user = await SeedUser(new PreferenceChanges { NutritionModule = false });
        await Assert.ThrowsAsync<NutritionModuleOffException>(() => Push(user, Record("a", 200)));
        Assert.Empty(await Days(user));
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Users;
using UnitTests.Application.Mocks;
using UnitTests.Application.Shared;

namespace UnitTests.Application.Nutrition;

/// <summary>#181 and #183: what the next meal is offered.</summary>
public sealed class SuggestNextMealTests : ApplicationTestBase
{
    private static readonly DateOnly Today = new(2026, 12, 13);
    private static readonly DateTimeOffset At8 = new(2026, 12, 13, 8, 0, 0, TimeSpan.Zero);

    private readonly User _user = User.Create("user@example.com", "alice", "hash", "Alice", "Smith", 80m, 180, 3, new DateOnly(1990, 1, 1));
    private readonly FakeMealIdeas _ideas = new();

    private SuggestNextMeal Suggest => new(UnitOfWork, StubCurrentUser.With(_user.Id), new FakeTrainingDaysQuery(), _ideas);

    private async Task Seed(PreferenceChanges? preferences = null)
    {
        if (preferences is not null) _user.UpdatePreferences(preferences);
        await UserRepository.Save(_user);
        await NutritionTargetsRepository.Save(NutritionTargets.Create(_user.Id, new DateOnly(2026, 11, 1), 1500, 100, 180, 40));
        _ideas.Ideas.Add(new MealIdea(MealOccasion.Breakfast,
            [new("usda:1", "Oats", new NutrientsData(370, 13, 60, 7), 60), new("usda:2", "Milk", new NutrientsData(64, 3, 5, 4), 200)], 50));
    }

    [Fact]
    public async Task ANewUser_GetsBreakfastIdeasScaledToTheBudget()
    {
        await Seed();

        var output = await Suggest.Execute(new SuggestNextMealInput(Today, At8));

        var idea = Assert.Single(output.Suggestions);
        Assert.Equal(("idea", "Idea · common breakfast"), (idea.Kind, idea.Title));
        Assert.Equal(450, output.Budget!.Kcal);
        Assert.All(idea.Items, i => Assert.NotNull(i.Idea));
    }

    [Fact]
    public async Task MealIdeasOff_LeavesThemOut()
    {
        await Seed(new PreferenceChanges { MealIdeas = false });

        Assert.Empty((await Suggest.Execute(new SuggestNextMealInput(Today, At8))).Suggestions);
    }

    [Fact]
    public async Task FoodSuggestionsOff_IsEmpty()
    {
        await Seed(new PreferenceChanges { FoodSuggestions = false });

        Assert.Empty((await Suggest.Execute(new SuggestNextMealInput(Today, At8))).Suggestions);
    }

    [Fact]
    public async Task MealsYouHadLatelyAroundThisTime_AreOffered_NotThoseOfAnotherTime()
    {
        await Seed(new PreferenceChanges { MealIdeas = false });
        var log = new LogFoodEntry(UnitOfWork, StubCurrentUser.With(_user.Id), CreateLogger<LogFoodEntry>());
        Task Eat(int daysAgo, int hour, string name) => log.Execute(new LogFoodEntryInput(Today.AddDays(-daysAgo), Name: name, Nutrients: new(400, 25, 45, 11),
            LoggedAt: Today.AddDays(-daysAgo).ToDateTime(new TimeOnly(hour, 0), DateTimeKind.Utc)));
        await Eat(1, 8, "Pancakes");
        await Eat(2, 8, "Porridge");
        await Eat(1, 19, "Lasagne");

        var output = await Suggest.Execute(new SuggestNextMealInput(Today, At8, QuickAdds: true));

        Assert.Equal([("again", "Pancakes", Today.AddDays(-1)), ("again", "Porridge", Today.AddDays(-2))],
            output.Suggestions.Select(m => (m.Kind, m.Items.Single().Food!.Name, m.Last!.Value)).OrderBy(m => m.Name));
    }
}

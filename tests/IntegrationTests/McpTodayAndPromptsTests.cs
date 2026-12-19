using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>The today resource and the one-click prompts (#307) through the real HTTP pipeline.</summary>
[Collection(PostgresCollection.Name)]
public class McpTodayAndPromptsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Today(HttpClient client)
    {
        var read = await Call(client, "resources/read", new { uri = "bloom://today" });
        return JsonElement.Parse(read.GetProperty("contents")[0].GetProperty("text").GetString()!);
    }

    private static async Task<List<string>> PromptNames(HttpClient client) =>
        (await Call(client, "prompts/list", new { })).GetProperty("prompts").EnumerateArray().Select(p => p.GetProperty("name").GetString()!).ToList();

    [SkippableFact]
    public async Task Today_is_listed_and_returns_the_summary()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var listed = (await Call(reader, "resources/list", new { })).GetProperty("resources").EnumerateArray()
            .Select(r => r.GetProperty("uri").GetString()).ToList();
        var today = await Today(reader);

        Assert.Contains("bloom://today", listed);
        Assert.True(today.TryGetProperty("date", out _));
        Assert.True(today.TryGetProperty("food", out var food) && food.ValueKind == JsonValueKind.Object);
    }

    [SkippableFact]
    public async Task With_nutrition_off_today_leaves_food_and_water_out()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = false } })).EnsureSuccessStatusCode();
        try
        {
            var today = await Today(reader);
            Assert.Equal(JsonValueKind.Null, today.GetProperty("food").ValueKind);
            Assert.Equal(JsonValueKind.Null, today.GetProperty("water").ValueKind);
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = true } })).EnsureSuccessStatusCode();
        }
    }

    [SkippableFact]
    public async Task The_four_prompts_are_listed_with_their_arguments_and_the_meal_one_follows_nutrition()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var prompts = (await Call(reader, "prompts/list", new { })).GetProperty("prompts").EnumerateArray().ToList();
        Assert.Equal(
            ["meal_for_what_is_left", "plan_my_week", "post_workout_debrief", "sunday_review"],
            prompts.Select(p => p.GetProperty("name").GetString()!).Order().ToList());
        Assert.Contains(prompts, p => p.GetProperty("name").GetString() == "plan_my_week"
            && p.GetProperty("arguments").EnumerateArray().Any(a => a.GetProperty("name").GetString() == "sessions"));

        var debrief = await Call(reader, "prompts/get", new { name = "sunday_review", arguments = new { week = "2026-12-14" } });
        Assert.Contains("2026-12-14", debrief.GetProperty("messages")[0].GetProperty("content").GetProperty("text").GetString());

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = false } })).EnsureSuccessStatusCode();
        try
        {
            var names = await PromptNames(reader);
            Assert.DoesNotContain("meal_for_what_is_left", names);
            Assert.Contains("sunday_review", names);
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = true } })).EnsureSuccessStatusCode();
        }
    }
}

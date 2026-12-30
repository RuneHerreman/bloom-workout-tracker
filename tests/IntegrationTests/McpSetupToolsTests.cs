using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>#295: gear, shared templates, undoing an import, the leaderboard and settings by talking. Names are unique per test and every setting changed is put back: the seeded user is shared.</summary>
[Collection(PostgresCollection.Name)]
public class McpSetupToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static async Task<bool> Fails(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        return result.TryGetProperty("isError", out var failed) && failed.GetBoolean();
    }

    private static async Task<List<string>> ToolNames(HttpClient client) =>
        (await Tools(client)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()!).ToList();

    private static async Task<Guid> ExerciseId(HttpClient client, string name) =>
        (await Run(client, "search_exercises", new { q = name })).GetProperty("exercises")[0].GetProperty("id").GetGuid();

    private static async Task SetGear(HttpClient session, IEnumerable<string> gear) =>
        (await session.PutAsJsonAsync("/api/users/me/gear", new { gear })).EnsureSuccessStatusCode();

    private static async Task<List<string>> GearOf(HttpClient session) =>
        (await session.GetFromJsonAsync<JsonElement>("/api/users/me")).GetProperty("gear").EnumerateArray().Select(g => g.GetString()!).ToList();

    private static async Task<string> Import(HttpClient session, Guid exercise, string workout, string file, string? gear = null)
    {
        var response = await session.PostAsJsonAsync("/api/logs/import", new
        {
            fileName = file,
            workouts = new[]
            {
                new
                {
                    name = workout,
                    loggedAt = "2020-03-02T10:00:00Z",
                    exercises = new[]
                    {
                        new { exerciseId = exercise, order = 0, gear = gear is null ? Array.Empty<string>() : [gear],
                              sets = new[] { new { type = "Strength", order = 0, reps = 5, weight = 60m, weightUnit = "Kg" } } },
                    },
                },
            },
        });
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("importedIds")[0].GetString()!;
    }

    [SkippableFact]
    public async Task Retiring_gear_takes_it_off_the_list_and_the_workouts_keep_it()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var original = await GearOf(session);
        var shoe = $"Pegasus {Guid.NewGuid():N}"[..20];
        try
        {
            await SetGear(session, [.. original, shoe]);
            var workoutId = await Import(session, await ExerciseId(writer, "Squat"), $"Run {shoe}", $"gear-{shoe}.json", shoe);

            var retired = await Run(writer, "update_gear", new { action = "retire", name = shoe[..12] });

            Assert.True(retired.GetProperty("changed").GetBoolean());
            Assert.DoesNotContain(shoe, await GearOf(session));
            var history = await session.GetFromJsonAsync<JsonElement>($"/api/logs?tracks=false&gear={Uri.EscapeDataString(shoe)}");
            Assert.Equal(workoutId, history[0].GetProperty("id").GetString());
        }
        finally
        {
            await SetGear(session, original);
        }
    }

    [SkippableFact]
    public async Task An_unclear_gear_name_changes_nothing_and_a_rename_follows_the_history()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var original = await GearOf(session);
        var tag = Guid.NewGuid().ToString("N")[..8];
        string[] pair = [$"Alpha {tag}", $"Alpha {tag} two"];
        try
        {
            await SetGear(session, [.. original, .. pair]);

            var unclear = await Run(writer, "update_gear", new { action = "retire", name = $"Alpha {tag}x" });
            var several = await Run(writer, "update_gear", new { action = "rename", name = "Alpha", newName = "Beta" });

            Assert.False(unclear.GetProperty("changed").GetBoolean());
            Assert.False(several.GetProperty("changed").GetBoolean());
            Assert.Contains(pair[0], several.GetProperty("candidates").EnumerateArray().Select(c => c.GetString()));
            Assert.Equal(original.Count + 2, (await GearOf(session)).Count);

            var renamed = await Run(writer, "update_gear", new { action = "rename", name = pair[1], newName = $"Beta {tag}" });
            Assert.True(renamed.GetProperty("changed").GetBoolean());
            Assert.Contains($"Beta {tag}", await GearOf(session));
            var icon = await Run(writer, "update_gear", new { action = "icon", name = $"Beta {tag}", iconKind = "shoe" });
            Assert.True(icon.GetProperty("changed").GetBoolean());
            Assert.Contains(await Run(writer, "get_gear", new { }) is var gear ? gear.GetProperty("gear").EnumerateArray() : [],
                g => g.GetProperty("name").GetString() == $"Beta {tag}" && g.GetProperty("icon").GetString() == "shoe");
        }
        finally
        {
            await SetGear(session, original);
        }
    }

    [SkippableFact]
    public async Task A_shared_template_file_imports_among_my_templates()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var squat = await ExerciseId(writer, "Squat");
        var name = $"Shared leg day {Guid.NewGuid():N}"[..28];
        var file = JsonSerializer.Serialize(new
        {
            format = "bloom.template",
            version = 1,
            name,
            exercises = new[] { new { exerciseId = squat, order = 0, sets = new[] { new { type = "Strength", order = 0, reps = 5 } } } },
            catalogExercises = new[] { new { id = squat, name = "Squat" } },
            customExercises = Array.Empty<object>(),
        });

        var preview = await Run(writer, "import_template", new { file, preview = true });
        Assert.Equal(JsonValueKind.Null, preview.GetProperty("workoutTemplateId").ValueKind);
        Assert.DoesNotContain(name, await TemplateNames(session));

        var imported = await Run(writer, "import_template", new { file });

        Assert.Contains(name, await TemplateNames(session));
        (await session.DeleteAsync($"/api/templates/{imported.GetProperty("workoutTemplateId").GetString()}")).EnsureSuccessStatusCode();
        Assert.True(await Fails(writer, "import_template", new { file = "{\"format\":\"nope\"}" }));
    }

    private static async Task<List<string?>> TemplateNames(HttpClient session) =>
        (await session.GetFromJsonAsync<JsonElement>("/api/templates")).EnumerateArray().Select(t => t.GetProperty("name").GetString()).ToList();

    [SkippableFact]
    public async Task Undoing_an_import_is_a_two_call_delete()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var file = $"undo-{Guid.NewGuid():N}.csv";
        var workoutId = await Import(session, await ExerciseId(writer, "Bench Press"), $"Imported {file}"[..30], file);
        var batch = (await Run(writer, "list_imports", new { })).GetProperty("imports").EnumerateArray()
            .First(b => b.GetProperty("fileName").GetString() == file).GetProperty("id").GetString();

        var first = await Run(writer, "undo_import", new { importId = batch });

        Assert.False(first.GetProperty("deleted").GetBoolean());
        Assert.Contains("1 workouts", first.GetProperty("willDelete").GetString());
        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync($"/api/logs/{workoutId}")).StatusCode);
        Assert.True(await Fails(writer, "undo_import", new { importId = batch, confirm = "not-a-code" }));

        var second = await Run(writer, "undo_import", new { importId = batch, confirm = first.GetProperty("confirmCode").GetString() });

        Assert.True(second.GetProperty("deleted").GetBoolean());
        Assert.NotEqual(HttpStatusCode.OK, (await session.GetAsync($"/api/logs/{workoutId}")).StatusCode);
    }

    [SkippableFact]
    public async Task Turning_off_nutrition_changes_the_setting_and_its_tools_disappear()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        using var writer = await WithToken(factory, session, "read", "write");
        try
        {
            Assert.Contains("log_food", await ToolNames(writer));
            await Run(writer, "change_setting", new { setting = "nutritionModule", value = "true" });

            var changed = await Run(writer, "change_setting", new { setting = "nutritionModule", value = "off" });

            Assert.True(changed.GetProperty("changed").GetBoolean());
            Assert.Equal("true", changed.GetProperty("old").GetString());
            Assert.Equal("false", changed.GetProperty("new").GetString());
            Assert.Equal("nutritionModule: true → false.", changed.GetProperty("message").GetString());
            Assert.False((await session.GetFromJsonAsync<JsonElement>("/api/users/me/preferences")).GetProperty("modules").GetProperty("nutrition").GetBoolean());
            Assert.DoesNotContain("log_food", await ToolNames(writer));
            Assert.Equal("false", (await Run(reader, "get_settings", new { })).GetProperty("nutritionModule").GetString());
            Assert.True(await Fails(reader, "change_setting", new { setting = "nutritionModule", value = "true" }));
        }
        finally
        {
            await Run(writer, "change_setting", new { setting = "nutritionModule", value = "true" });
        }
        Assert.Contains("log_food", await ToolNames(writer));
    }

    [SkippableFact]
    public async Task An_unknown_setting_changes_nothing_and_accounts_and_tokens_are_out_of_reach()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");

        var unknown = await Run(writer, "change_setting", new { setting = "password", value = "hunter2" });
        var tokens = await Run(writer, "change_setting", new { setting = "tokens", value = "false" });
        var near = await Run(writer, "change_setting", new { setting = "recap", value = "true" });

        Assert.False(unknown.GetProperty("changed").GetBoolean());
        Assert.False(tokens.GetProperty("changed").GetBoolean());
        Assert.False(near.GetProperty("changed").GetBoolean());
        Assert.Contains("weeklyRecapEmail", near.GetProperty("candidates").EnumerateArray().Select(c => c.GetString()));
        Assert.True(await Fails(writer, "change_setting", new { setting = "mealsPerDay", value = "many" }));
        var countries = await Run(writer, "change_setting", new { setting = "foodCountries", value = "en:belgium, en:france" });
        Assert.Equal("en:belgium, en:france", countries.GetProperty("new").GetString());
        var settings = (await Run(writer, "get_settings", new { })).EnumerateObject().Select(p => p.Name).ToList();
        Assert.DoesNotContain(settings, n => n.Contains("password", StringComparison.OrdinalIgnoreCase) || n.Contains("token", StringComparison.OrdinalIgnoreCase));
    }

    [SkippableFact]
    public async Task The_leaderboard_tool_is_listed_only_while_the_leaderboard_is_on()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        using var writer = await WithToken(factory, session, "read", "write");
        try
        {
            await Run(writer, "change_setting", new { setting = "leaderboardModule", value = "true" });
            Assert.Contains("get_leaderboard", await ToolNames(reader));
            var board = await Run(reader, "get_leaderboard", new { });
            Assert.Equal(DateTime.UtcNow.Year, board.GetProperty("year").GetInt32());

            await Run(writer, "change_setting", new { setting = "leaderboardModule", value = "false" });

            Assert.DoesNotContain("get_leaderboard", await ToolNames(reader));
            Assert.True(await Fails(reader, "get_leaderboard", new { }));
        }
        finally
        {
            await Run(writer, "change_setting", new { setting = "leaderboardModule", value = "true" });
        }
    }
}

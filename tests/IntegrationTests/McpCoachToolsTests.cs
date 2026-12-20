using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>The coach tools of the MCP epic (#286): logging set by set, undoing, readiness.</summary>
[Collection(PostgresCollection.Name)]
public class McpCoachToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static object Sets(string exercise, int count, int reps = 8) =>
        new { exercise, sets = Enumerable.Repeat(new { reps, weight = 80 }, count).ToArray() };

    private static IEnumerable<JsonElement> SetsOf(JsonElement workout, int exercise) =>
        workout.GetProperty("exercises")[exercise].GetProperty("sets").EnumerateArray();

    [SkippableFact]
    public async Task Sets_without_an_id_go_on_the_workout_of_today_and_carry_on_its_exercise()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var logged = await Run(writer, "log_workout", new { name = $"Mcp sets {Guid.NewGuid():N}", exercises = new[] { Sets("Squat", 3) } });
        var id = logged.GetProperty("workoutId").GetGuid();

        var more = await Run(writer, "log_sets", new { exercises = new[] { Sets("Squat", 2, reps: 5), Sets("Bench Press", 1) } });

        Assert.Equal(id, more.GetProperty("workoutId").GetGuid());
        Assert.Equal(6, more.GetProperty("setsInWorkout").GetInt32());
        var stored = await session.GetFromJsonAsync<JsonElement>($"/api/logs/{id}");
        Assert.Equal(2, stored.GetProperty("exercises").GetArrayLength());
        Assert.Equal([0, 1, 2, 3, 4], SetsOf(stored, 0).Select(s => s.GetProperty("order").GetInt32()).Order());
    }

    [SkippableFact]
    public async Task Sets_on_an_unclear_exercise_log_nothing()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var logged = await Run(writer, "log_workout", new { name = $"Mcp sets {Guid.NewGuid():N}", exercises = new[] { Sets("Squat", 2) } });
        var id = logged.GetProperty("workoutId").GetGuid();

        var output = await Run(writer, "log_sets", new { workoutId = id, exercises = new[] { Sets("Squ", 1) } });

        Assert.NotEmpty(output.GetProperty("unclear")[0].GetProperty("candidates").EnumerateArray());
        Assert.Equal(2, SetsOf(await session.GetFromJsonAsync<JsonElement>($"/api/logs/{id}"), 0).Count());
    }

    [SkippableFact]
    public async Task Undo_takes_the_last_set_off_and_keeps_the_only_one()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var logged = await Run(writer, "log_workout", new { name = $"Mcp undo {Guid.NewGuid():N}", exercises = new[] { Sets("Squat", 2) } });
        var id = logged.GetProperty("workoutId").GetGuid();

        var undone = await Run(writer, "undo_last_set", new { workoutId = id });
        Assert.Equal(1, undone.GetProperty("setsInWorkout").GetInt32());

        var refused = await Call(writer, "tools/call", new { name = "undo_last_set", arguments = new { workoutId = id } });
        Assert.True(refused.GetProperty("isError").GetBoolean());
        Assert.Contains("only set", refused.GetProperty("content")[0].GetProperty("text").GetString());
    }

    [SkippableFact]
    public async Task Undo_takes_the_set_logged_last_after_going_back_to_an_earlier_exercise()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var logged = await Run(writer, "log_workout", new { name = $"Mcp undo {Guid.NewGuid():N}", exercises = new[] { Sets("Bench Press", 3), Sets("Squat", 3) } });
        var id = logged.GetProperty("workoutId").GetGuid();
        await Run(writer, "log_sets", new { workoutId = id, exercises = new[] { Sets("Bench Press", 1, reps: 5) } });

        var undone = await Run(writer, "undo_last_set", new { workoutId = id });

        Assert.Equal("Bench Press", undone.GetProperty("exercise").GetString());
        Assert.Equal(5, undone.GetProperty("reps").GetInt32());
        var stored = await session.GetFromJsonAsync<JsonElement>($"/api/logs/{id}");
        Assert.Equal(2, stored.GetProperty("exercises").GetArrayLength());
        Assert.All(stored.GetProperty("exercises").EnumerateArray(), e => Assert.Equal(3, e.GetProperty("sets").GetArrayLength()));
    }

    [SkippableTheory]
    [InlineData("log_sets")]
    [InlineData("undo_last_set")]
    public async Task A_read_token_cannot_write(string tool)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var refused = await Call(reader, "tools/call", new { name = tool, arguments = new { } });

        Assert.True(refused.GetProperty("isError").GetBoolean());
        Assert.Contains("write scope", refused.GetProperty("content")[0].GetProperty("text").GetString());
    }

    [SkippableFact]
    public async Task Readiness_is_listed_and_follows_the_training_science_module()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        Assert.Contains("get_readiness", (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()));

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { trainingScience = false } })).EnsureSuccessStatusCode();
        try
        {
            Assert.DoesNotContain("get_readiness", (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()));
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { trainingScience = true } })).EnsureSuccessStatusCode();
        }
    }

    [SkippableFact]
    public async Task What_if_gives_weight_per_week_with_a_range_and_says_when_it_uses_the_formula()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        await Run(writer, "log_body_weight", new { weightKg = 80, date = DateTime.UtcNow.ToString("yyyy-MM-dd") });

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new { expenditureEstimate = false } })).EnsureSuccessStatusCode();
        try
        {
            var projection = (await Run(writer, "what_if", new
            {
                intakeKcal = 2200,
                weeks = 8,
                training = new[] { new { kind = "Running", sessionsPerWeek = 2 } },
            })).GetProperty("projection");

            Assert.Equal("Formula", projection.GetProperty("expenditureSource").GetString());
            Assert.Equal(9, projection.GetProperty("weeks").GetArrayLength());
            var last = projection.GetProperty("weeks")[8];
            Assert.True(last.GetProperty("lowKg").GetDouble() < last.GetProperty("weightKg").GetDouble());
            Assert.True(last.GetProperty("highKg").GetDouble() > last.GetProperty("weightKg").GetDouble());
            Assert.Contains(projection.GetProperty("training")[0].GetProperty("basis").GetString(), new[] { "Sessions", "MetEstimate" });
            Assert.True(projection.GetProperty("training")[0].GetProperty("kcalPerSession").GetInt32() > 0);
            Assert.Contains("formula", projection.GetProperty("rangeBasis").GetString());
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new { expenditureEstimate = true } })).EnsureSuccessStatusCode();
        }
    }

    [SkippableFact]
    public async Task What_if_follows_the_nutrition_module()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        Assert.Contains("what_if", (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()));

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = false } })).EnsureSuccessStatusCode();
        try
        {
            Assert.DoesNotContain("what_if", (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()));
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { nutrition = true } })).EnsureSuccessStatusCode();
        }
    }

    [SkippableTheory]
    [InlineData("get_goals")]
    [InlineData("get_training_load")]
    [InlineData("get_insights")]
    [InlineData("get_year_in_review")]
    [InlineData("predict_races")]
    [InlineData("list_templates")]
    [InlineData("list_programs")]
    public async Task The_coach_read_tools_answer_with_a_read_token(string tool)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var result = await Call(reader, "tools/call", new { name = tool, arguments = new { } });

        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
    }

    [SkippableFact]
    public async Task Goal_and_program_tools_follow_their_modules()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        async Task<List<string?>> Names() => (await Tools(reader)).GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString()).ToList();
        Assert.Contains("get_goals", await Names());

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { goals = false, programs = false } })).EnsureSuccessStatusCode();
        try
        {
            var off = await Names();
            Assert.DoesNotContain("get_goals", off);
            Assert.DoesNotContain("delete_goal", off);
            Assert.DoesNotContain("list_programs", off);
            Assert.DoesNotContain("delete_program", off);
            Assert.Contains("list_templates", off);
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { goals = true, programs = true } })).EnsureSuccessStatusCode();
        }
    }

    [SkippableFact]
    public async Task A_food_entry_is_deleted_in_two_calls_and_water_is_added()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        await Run(writer, "log_food", new { date = "2020-02-02", items = new[] { new { name = "Mcp snack", kcal = 120 } } });
        var entry = (await Run(writer, "get_food_day", new { date = "2020-02-02" })).GetProperty("day").GetProperty("entries")[0].GetProperty("id").GetGuid();

        var preview = await Run(writer, "delete_food_entry", new { date = "2020-02-02", entryId = entry });
        Assert.Contains("Mcp snack", preview.GetProperty("willDelete").GetString());
        await Run(writer, "delete_food_entry", new { date = "2020-02-02", entryId = entry, confirm = preview.GetProperty("confirmCode").GetString() });

        Assert.Empty((await Run(writer, "get_food_day", new { date = "2020-02-02" })).GetProperty("day").GetProperty("entries").EnumerateArray());
        await Run(writer, "log_water", new { ml = 500, date = "2020-02-02" });
        // Each call adds a drink to the day; the answer has the day's water so far.
        Assert.Equal(750, (await Run(writer, "log_water", new { ml = 250, date = "2020-02-02" })).GetProperty("water").GetProperty("ml").GetInt32());
    }

    [SkippableFact]
    public async Task Someone_elses_or_unknown_ids_are_nothing_of_yours()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");

        foreach (var (tool, arguments) in new (string, object)[]
        {
            ("delete_goal", new { goalId = Guid.NewGuid() }),
            ("delete_template", new { templateId = Guid.NewGuid() }),
            ("delete_program", new { programId = Guid.NewGuid() }),
            ("delete_saved_meal", new { savedMealId = Guid.NewGuid() }),
        })
        {
            var refused = await Call(writer, "tools/call", new { name = tool, arguments });
            Assert.True(refused.GetProperty("isError").GetBoolean(), tool);
            Assert.Contains("of yours", refused.GetProperty("content")[0].GetProperty("text").GetString());
        }
    }

    [SkippableFact]
    public async Task The_weekly_summary_has_a_row_for_each_day()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        var week = await Run(reader, "get_weekly_summary", new { });

        Assert.Equal(7, week.GetProperty("days").GetArrayLength());
    }

    [SkippableFact]
    public async Task A_workout_is_edited_and_finished_without_touching_its_sets()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        var logged = await Run(writer, "log_workout", new
        {
            name = "Typo day",
            at = "2020-03-03T10:00:00Z",
            exercises = new[] { new { exercise = "Bench Press", sets = new[] { new { reps = 5, weight = 60 } } } },
        });
        var id = logged.GetProperty("workoutId").GetGuid();

        var edited = await Run(writer, "edit_workout", new { workoutId = id, name = "Chest day", note = "felt strong" });
        Assert.Equal("Chest day", edited.GetProperty("name").GetString());
        var finished = await Run(writer, "finish_workout", new { workoutId = id, sessionRpe = 7 });
        Assert.Equal(7, finished.GetProperty("sessionRpe").GetInt32());
        Assert.Equal("felt strong", finished.GetProperty("note").GetString());

        var workout = await Run(writer, "get_workout", new { id });
        Assert.Contains("Bench Press", workout.ToString());
    }

    [SkippableFact]
    public async Task A_template_becomes_a_program_and_a_goal_is_set_and_archived()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");

        var saved = await Run(writer, "save_template", new
        {
            name = "Mcp push",
            exercises = new[] { new { exercise = "Bench Press", sets = new[] { new { reps = 8 }, new { reps = 8 } } } },
        });
        Assert.True(saved.TryGetProperty("templateId", out var templateId) && templateId.ValueKind == JsonValueKind.String, saved.ToString());

        var program = await Run(writer, "save_program", new { name = "Mcp plan", days = new[] { new { weekday = "Monday", template = "Mcp push" } } });
        var programId = program.GetProperty("program").GetProperty("id").GetGuid();
        await Run(writer, "start_program", new { programId, startDate = "2030-01-07", repeats = true });
        Assert.Contains("Mcp plan", (await Run(writer, "list_programs", new { })).ToString());

        var goal = await Run(writer, "create_goal", new { kind = "Frequency", target = 3, periods = 4 });
        var goalId = goal.GetProperty("id").GetGuid();
        await Run(writer, "archive_goal", new { goalId });

        var planned = await Run(writer, "save_program", new
        {
            programId,
            weekPlan = new object[] { new { rir = 3 }, new { rir = 1, repsDelta = -2, setDelta = 1 }, new { rir = 4, deload = true } },
        });
        var weeks = planned.GetProperty("program").GetProperty("weeks");
        Assert.Equal(3, weeks.GetArrayLength());
        Assert.Equal(1, weeks[1].GetProperty("rir").GetInt32());
        Assert.Equal(-2, weeks[1].GetProperty("repsDelta").GetInt32());
        Assert.Equal(1, weeks[1].GetProperty("setDelta").GetInt32());
        Assert.True(weeks[2].GetProperty("deload").GetBoolean());
        Assert.Equal("Mcp plan", planned.GetProperty("program").GetProperty("name").GetString());
        Assert.Equal(1, planned.GetProperty("program").GetProperty("days").GetArrayLength());

        var tooHard = await Call(writer, "tools/call", new { name = "save_program", arguments = new { programId, weekPlan = new[] { new { rir = 9 } } } });
        Assert.True(tooHard.GetProperty("isError").GetBoolean());

        var unclear = await Call(writer, "tools/call", new { name = "save_program", arguments = new { name = "Bad", days = new[] { new { weekday = "Friday", template = "No such template" } } } });
        Assert.True(unclear.GetProperty("isError").GetBoolean());
    }

    [SkippableFact]
    public async Task A_food_entry_and_a_food_can_be_changed()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        await Run(writer, "log_food", new { date = "2020-04-04", items = new[] { new { name = "Mcp bar", kcal = 200 } } });
        var entry = (await Run(writer, "get_food_day", new { date = "2020-04-04" })).GetProperty("day").GetProperty("entries")[0].GetProperty("id").GetGuid();

        var updated = await Run(writer, "update_food_entry", new { date = "2020-04-04", entryId = entry, name = "Mcp bar (big)" });

        Assert.Contains("Mcp bar (big)", updated.ToString());
    }

    [SkippableFact]
    public async Task A_read_token_cannot_use_the_new_write_tools()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");

        foreach (var (tool, arguments) in new (string, object)[]
        {
            ("edit_workout", new { workoutId = Guid.NewGuid(), name = "x" }),
            ("check_in", new { fatigue = 3, sleepQuality = 3, soreness = 3, stress = 3, mood = 3 }),
            ("create_goal", new { kind = "Frequency", target = 3 }),
            ("save_template", new { name = "x", exercises = Array.Empty<object>() }),
        })
        {
            var refused = await Call(reader, "tools/call", new { name = tool, arguments });
            Assert.True(refused.GetProperty("isError").GetBoolean(), tool);
        }
    }

    [SkippableFact]
    public async Task Up_next_gives_the_same_template_as_the_dashboard_and_plan_week_plans_with_it()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        await Run(writer, "save_template", new { name = $"Mcp up next {Guid.NewGuid():N}", exercises = new[] { Sets("Squat", 3) } });

        var tool = await Run(writer, "get_up_next", new { });
        var card = await session.GetFromJsonAsync<JsonElement>("/api/templates/up-next");
        var plan = await Run(writer, "plan_week", new { });

        var id = tool.GetProperty("next").GetProperty("templateId").GetGuid();
        Assert.Equal(card.GetProperty("next").GetProperty("templateId").GetGuid(), id);
        Assert.False(string.IsNullOrEmpty(plan.GetProperty("plan").GetProperty("summary").GetString()));
        Assert.NotEmpty(plan.GetProperty("plan").GetProperty("sessions").EnumerateArray());
    }

    [SkippableFact]
    public async Task Up_next_and_plan_week_follow_the_training_science_module_and_today_leaves_up_next_out()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var reader = await WithToken(factory, session, "read");
        static IEnumerable<string?> Names(JsonElement tools) => tools.GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString());
        Assert.Contains("plan_week", Names(await Tools(reader)));

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { trainingScience = false } })).EnsureSuccessStatusCode();
        try
        {
            var names = Names(await Tools(reader)).ToList();
            Assert.DoesNotContain("get_up_next", names);
            Assert.DoesNotContain("plan_week", names);
            var read = await Call(reader, "resources/read", new { uri = "bloom://today" });
            var today = JsonElement.Parse(read.GetProperty("contents")[0].GetProperty("text").GetString()!);
            Assert.Equal(JsonValueKind.Null, today.GetProperty("upNext").ValueKind);
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { trainingScience = true } })).EnsureSuccessStatusCode();
        }
    }
}

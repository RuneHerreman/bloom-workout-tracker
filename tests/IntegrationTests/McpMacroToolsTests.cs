using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

using static McpTestClient;

/// <summary>#291: the weekly macro check-in, energy balance and setting a cut or bulk by talking. Each test signs up its own user: setting a goal can't be undone, and the seeded user is shared.</summary>
[Collection(PostgresCollection.Name)]
public class McpMacroToolsTests(PostgresFixture db)
{
    private static async Task<JsonElement> Run(HttpClient client, string name, object arguments)
    {
        var result = await Call(client, "tools/call", new { name, arguments });
        Assert.False(result.TryGetProperty("isError", out var failed) && failed.GetBoolean(), result.ToString());
        return JsonElement.Parse(result.GetProperty("content")[0].GetProperty("text").GetString()!);
    }

    private static async Task Ok(Task<HttpResponseMessage> request) => (await request).EnsureSuccessStatusCode();

    private static async Task<int> TargetKcal(HttpClient session, string date) =>
        (await session.GetFromJsonAsync<JsonElement>($"/api/food/targets?date={date}")).GetProperty("targets").GetProperty("kcal").GetInt32();

    private static Task Goal(HttpClient session, string goal = "Lose") =>
        Ok(session.PutAsJsonAsync("/api/food/goal", new { goal, ratePct = 0.5, proteinPerKg = 2.2, split = "Balanced", checkInDay = "Monday" }));

    [SkippableFact]
    public async Task A_waiting_check_in_comes_with_the_proposed_targets_and_why()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedUpFresh(factory);
        using var reader = await WithToken(factory, session, "read");
        await Ok(session.PutAsJsonAsync("/api/food/targets", new { kcal = 2400, proteinG = 170, carbsG = 260, fatG = 75, from = "2022-03-01" }));
        await Ok(session.PutAsJsonAsync("/api/body/2022-03-05", new { weightKg = 80m }));
        await Goal(session);
        var made = await (await session.PostAsync("/api/food/check-in?today=2022-03-07", null)).Content.ReadFromJsonAsync<JsonElement>();

        var shown = await Run(reader, "get_check_in", new { today = "2022-03-07" });

        var checkIn = shown.GetProperty("checkIn");
        Assert.Equal(made.GetProperty("id").GetString(), checkIn.GetProperty("id").GetString());
        Assert.Equal("Pending", checkIn.GetProperty("status").GetString());
        Assert.Equal(2400, checkIn.GetProperty("previousKcal").GetInt32());
        Assert.True(checkIn.GetProperty("kcal").GetInt32() > 0);
        var why = string.Join(" ", shown.GetProperty("why").EnumerateArray().Select(w => w.GetString()));
        Assert.Contains("expenditure", why);
        Assert.Contains("weight trend", why);
        Assert.Contains("Current target 2400 kcal", why);
        await Run(await WithToken(factory, session, "read", "write"), "answer_check_in", new { answer = "skip" });
    }

    [SkippableFact]
    public async Task Accepting_changes_the_targets_from_the_day_and_skipping_leaves_them()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedUpFresh(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        await Ok(session.PutAsJsonAsync("/api/food/targets", new { kcal = 2400, proteinG = 170, carbsG = 260, fatG = 75, from = "2022-03-01" }));
        await Ok(session.PutAsJsonAsync("/api/body/2022-04-02", new { weightKg = 80m }));
        await Goal(session);

        var proposed = (await Run(writer, "run_check_in", new { today = "2022-04-04" })).GetProperty("checkIn");
        var accepted = await Run(writer, "answer_check_in", new { answer = "accept", from = "2022-04-04" });

        Assert.Equal("Accepted", accepted.GetProperty("answer").GetString());
        Assert.Equal(2400, accepted.GetProperty("targets").GetProperty("before").GetProperty("kcal").GetInt32());
        Assert.Equal(proposed.GetProperty("kcal").GetInt32(), accepted.GetProperty("targets").GetProperty("after").GetProperty("kcal").GetInt32());
        Assert.Equal(2400, await TargetKcal(session, "2022-04-03"));
        Assert.Equal(proposed.GetProperty("kcal").GetInt32(), await TargetKcal(session, "2022-04-04"));

        var next = (await Run(writer, "run_check_in", new { today = "2022-04-11" })).GetProperty("checkIn");
        var skipped = await Run(writer, "answer_check_in", new { answer = "skip", checkInId = next.GetProperty("id").GetString() });

        Assert.Equal("Skipped", skipped.GetProperty("checkIn").GetProperty("status").GetString());
        Assert.Equal(await TargetKcal(session, "2022-04-04"), await TargetKcal(session, "2022-04-11"));
        Assert.Equal(proposed.GetProperty("kcal").GetInt32(), skipped.GetProperty("targets").GetProperty("after").GetProperty("kcal").GetInt32());
        Assert.Equal(JsonValueKind.Null, (await Run(writer, "get_check_in", new { today = "2022-04-11" })).GetProperty("checkIn").ValueKind);
    }

    [SkippableFact]
    public async Task Four_weeks_of_food_and_weigh_ins_give_intake_against_burn_per_week()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedUpFresh(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        for (var i = 0; i < 28; i++)
        {
            var date = new DateOnly(2021, 3, 1).AddDays(i).ToString("yyyy-MM-dd");
            await Ok(session.PostAsJsonAsync($"/api/food/days/{date}/entries",
                new { name = "Day", nutrients = new { kcal = 2000, proteinG = 150, carbsG = 200, fatG = 60 } }));
            await Run(writer, "close_food_day", new { date });
            if (i % 7 == 0) await Ok(session.PutAsJsonAsync($"/api/body/{date}", new { weightKg = 80m - i / 14m }));
        }

        var shown = await Run(writer, "get_energy_balance", new { weeks = 4, date = "2021-03-28", today = "2021-04-05" });

        var balance = shown.GetProperty("balance");
        Assert.Equal(0, balance.GetProperty("missing").GetArrayLength());
        var weeks = balance.GetProperty("weeks").EnumerateArray().ToList();
        Assert.Equal(4, weeks.Count);
        Assert.Equal("2021-03-01", weeks[0].GetProperty("weekStart").GetString());
        Assert.All(weeks, w =>
        {
            Assert.Equal(7, w.GetProperty("countedDays").GetInt32());
            Assert.True(w.GetProperty("intakeKcal").GetInt32() >= 14000); // reruns on the shared database add to the days
            Assert.True(w.GetProperty("burnKcal").GetInt32() > 0);
            Assert.False(string.IsNullOrEmpty(w.GetProperty("verdict").GetString()));
        });
        var expenditure = (await Run(writer, "get_expenditure", new { weeks = 4, today = "2021-04-05" })).GetProperty("expenditure");
        Assert.True(expenditure.GetProperty("kcal").GetInt32() > 0);
    }

    [SkippableFact]
    public async Task Cutting_at_half_a_kilo_a_week_sets_the_goal_and_the_targets_follow_from_the_expenditure()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedUpFresh(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        await Ok(session.PutAsJsonAsync("/api/food/targets", new { kcal = 2500, proteinG = 170, carbsG = 270, fatG = 80, from = "2022-05-01" }));
        await Ok(session.PutAsJsonAsync("/api/body/2022-05-01", new { weightKg = 80m }));

        var set = await Run(writer, "set_nutrition_goal", new { goal = "Lose", kgPerWeek = 0.5, today = "2022-05-02" });

        Assert.InRange(set.GetProperty("goal").GetProperty("ratePct").GetDecimal(), 0.6m, 0.65m);
        Assert.True(set.GetProperty("applied").GetBoolean());
        var checkIn = set.GetProperty("checkIn");
        var after = set.GetProperty("targets").GetProperty("after");
        Assert.Equal(checkIn.GetProperty("kcal").GetInt32(), after.GetProperty("kcal").GetInt32());
        Assert.True(after.GetProperty("kcal").GetInt32() < checkIn.GetProperty("expenditureKcal").GetInt32());
        Assert.Equal(2500, set.GetProperty("targets").GetProperty("before").GetProperty("kcal").GetInt32());
        Assert.NotEmpty(set.GetProperty("targets").GetProperty("changes").EnumerateArray());
        Assert.Equal(2500, await TargetKcal(session, "2022-05-01"));
        Assert.Equal(after.GetProperty("kcal").GetInt32(), await TargetKcal(session, "2022-05-02"));
        Assert.Equal("Lose", (await session.GetFromJsonAsync<JsonElement>("/api/food/check-in")).GetProperty("goal").GetProperty("goal").GetString());
    }

    [SkippableTheory]
    [InlineData("get_check_in", "weeklyCheckIn")]
    [InlineData("run_check_in", "weeklyCheckIn")]
    [InlineData("answer_check_in", "weeklyCheckIn")]
    [InlineData("get_energy_balance", "energyBalance")]
    [InlineData("get_expenditure", "expenditureEstimate")]
    public async Task With_its_setting_off_the_tool_is_not_listed_and_is_refused(string tool, string setting)
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedUpFresh(factory);
        using var writer = await WithToken(factory, session, "read", "write");
        Assert.Contains(tool, Names(await Tools(writer)));
        await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new Dictionary<string, bool> { [setting] = false } }));
        try
        {
            Assert.DoesNotContain(tool, Names(await Tools(writer)));
            var refused = await Call(writer, "tools/call", new { name = tool, arguments = new { answer = "skip" } });
            Assert.True(refused.GetProperty("isError").GetBoolean());
            Assert.Contains("turned off", refused.GetProperty("content")[0].GetProperty("text").GetString());
        }
        finally
        {
            await Ok(session.PatchAsJsonAsync("/api/users/me/preferences", new { feedback = new Dictionary<string, bool> { [setting] = true } }));
        }
    }

    private static List<string?> Names(JsonElement tools) => [.. tools.GetProperty("tools").EnumerateArray().Select(t => t.GetProperty("name").GetString())];
}

using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Domain.TrainingPrograms;
using Bloom.Domain.TrainingPrograms.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>Sick periods and the program around them (#395) through the real HTTP pipeline and Postgres.</summary>
[Collection(PostgresCollection.Name)]
public class SickDaysApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task A_program_stored_before_there_were_sick_days_still_reads()
    {
        db.SkipIfUnavailable();
        var user = TestData.NewUser();
        var program = TrainingProgram.Create(user.Id, "Old", [ProgramDay.Create(DayOfWeek.Monday, Guid.NewGuid())], [ProgramWeek.Create()]);
        await TestData.Save(db, async ctx =>
        {
            await new UserRepository(ctx).Save(user);
            await new TrainingProgramRepository(ctx).Save(program);
        });
        await using (var ctx = db.NewDomainContext())
            await ctx.Database.ExecuteSqlRawAsync("""
                UPDATE "TrainingPrograms" SET "Shifts" = NULL, "Changes" = '[{{"Date":"2026-12-07","To":null}}]'::jsonb WHERE "Id" = {0}
                """, program.Id.Value);

        await using var read = db.NewDomainContext();
        var stored = Assert.Single(await new TrainingProgramRepository(read).ForUser(user.Id));
        Assert.Empty(stored.Shifts);
        Assert.False(Assert.Single(stored.Changes).Sick);
    }

    [SkippableFact]
    public async Task Sick_skip_and_better_again_move_the_program_along()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();

        // A program every day, begun two weeks ago; sick the last ten days.
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var monday = today.AddDays(-(((int)today.DayOfWeek + 6) % 7) - 14);
        var (start, last) = (today.AddDays(-9), today.AddDays(-1));
        var templateId = Guid.NewGuid();
        var created = await client.PostAsJsonAsync("/api/programs", new
        {
            name = $"Block {Guid.NewGuid():N}",
            days = Enum.GetNames<DayOfWeek>().Select(weekday => new { weekday, templateId }),
            weeks = Enumerable.Range(0, 6).Select(_ => new { rir = 2, repsDelta = 0, setDelta = 0, deload = false }),
        });
        created.EnsureSuccessStatusCode();
        var id = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("program").GetProperty("id").GetGuid();
        (await client.PutAsJsonAsync($"/api/programs/{id}/start", new { startDate = monday, repeats = false })).EnsureSuccessStatusCode();

        var added = await client.PostAsJsonAsync("/api/sick-periods", new { start });
        added.EnsureSuccessStatusCode();
        var period = (await added.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("period").GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync("/api/sick-periods", new { start = today })).StatusCode);

        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync($"/api/programs/{id}/skip", new { dates = Array.Empty<DateOnly>() })).StatusCode);
        (await client.PostAsJsonAsync($"/api/programs/{id}/skip", new { dates = Enumerable.Range(0, 11).Select(start.AddDays) })).EnsureSuccessStatusCode();

        var back = (await client.GetFromJsonAsync<JsonElement>($"/api/sick-periods/{period}/return?lastDay={last:yyyy-MM-dd}&today={today:yyyy-MM-dd}")).GetProperty("program");
        Assert.Contains("ContinueWhereLeftOff", back.GetProperty("options").EnumerateArray().Select(o => o.GetProperty("choice").GetString()));

        (await client.PostAsJsonAsync($"/api/sick-periods/{period}/end", new { lastDay = last, today, program = "ContinueWhereLeftOff" })).EnsureSuccessStatusCode();

        var periods = (await client.GetFromJsonAsync<JsonElement>("/api/sick-periods")).GetProperty("periods");
        Assert.Equal(last.ToString("yyyy-MM-dd"), periods[0].GetProperty("end").GetString());
        var program = (await client.GetFromJsonAsync<JsonElement>("/api/programs")).GetProperty("programs").EnumerateArray().Single(p => p.GetProperty("id").GetGuid() == id);
        Assert.Equal(back.GetProperty("from").GetString(), Assert.Single(program.GetProperty("shifts").EnumerateArray()).GetProperty("from").GetString());
        // Today's and tomorrow's come back; the nine days gone by stay skipped.
        Assert.Equal(9, program.GetProperty("changes").GetArrayLength());
        Assert.All(program.GetProperty("changes").EnumerateArray(), c => Assert.True(c.GetProperty("sick").GetBoolean()));

        (await client.PutAsJsonAsync("/api/sick-periods/question", new { today })).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"/api/sick-periods/{period}")).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"/api/programs/{id}")).EnsureSuccessStatusCode();
    }
}

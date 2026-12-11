using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Domain.Insights;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>Feedback on insights and the note on a session (#91), over HTTP and in the database.</summary>
[Collection(PostgresCollection.Name)]
public class InsightFeedbackApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Feedback_needs_a_login_and_an_insight()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        const string url = "/api/insights/associations/feedback";
        object Body(string predictor) => new { outcome = "Strength", predictor, useful = true, dismissal = new { low = 1.5, high = 4.5 } };
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PutAsJsonAsync(url, Body("HrvAboveNormal"))).StatusCode);
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(url, Body("HrvAboveNormal"))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PutAsJsonAsync(url, Body("HrvAboveNormal"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(url, Body("Moon"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync(url, new { outcome = "Strength" })).StatusCode);

        var note = await client.GetFromJsonAsync<JsonElement>($"/api/insights/workouts/{Guid.NewGuid()}");
        Assert.Equal(JsonValueKind.Null, note.GetProperty("insight").ValueKind);
    }

    [SkippableFact]
    public async Task Feedback_reads_back_once_per_insight()
    {
        db.SkipIfUnavailable();
        var (user, _) = await TestData.SeedUserWithExercise(db);
        await TestData.Save(db, async ctx =>
        {
            var feedback = InsightFeedback.Create(user.Id, "Strength", "SleepLastNight");
            feedback.Rate(false);
            feedback.Dismiss(-1.5, 2.25);
            await new InsightFeedbackRepository(ctx).Save(feedback);
        });

        await using var ctx = db.NewDomainContext();
        var read = Assert.Single(await new InsightFeedbackRepository(ctx).ForUser(user.Id));
        Assert.Equal(("Strength", "SleepLastNight", false, -1.5, 2.25), (read.Outcome, read.Predictor, read.Useful, read.DismissedLow, read.DismissedHigh));
        Assert.True(read.Hides(2) && !read.Hides(3));
        await Assert.ThrowsAsync<DbUpdateException>(() => TestData.Save(db, c =>
            new InsightFeedbackRepository(c).Save(InsightFeedback.Create(user.Id, "Strength", "SleepLastNight"))));
    }
}

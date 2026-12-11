using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Domain.Health;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

/// <summary>The generic health ingest API (#40) through the real HTTP pipeline and Postgres.</summary>
[Collection(PostgresCollection.Name)]
public class IngestApiTests(PostgresFixture db)
{
    private static readonly DateOnly Day0 = new(2020, 1, 1);

    private static async Task<HttpClient> SignedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<HttpClient> WithToken(BloomApiFactory factory, HttpClient session, params string[] scopes)
    {
        var response = await session.PostAsJsonAsync("/api/users/me/access-tokens", new { name = $"ingest {Guid.NewGuid():N}", scopes });
        response.EnsureSuccessStatusCode();
        var secret = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("secret").GetString();
        var client = factory.NewClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return client;
    }

    private static object[] Days(string prefix, int count, int steps = 8000) =>
        [.. Enumerable.Range(0, count).Select(i => (object)new
        {
            source = "HealthConnect",
            externalId = $"{prefix}-{i}",
            date = Day0.AddDays(i).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
            steps = steps + i,
        })];

    private static async Task<JsonElement> Json(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    private static async Task<int> StoredCount(BloomApiFactory factory, string prefix)
    {
        using var scope = factory.Services.CreateScope();
        var ctx = scope.ServiceProvider.GetRequiredService<DomainDbContext>();
        return await ctx.Set<DailyActivity>().CountAsync(a => a.ExternalId.StartsWith(prefix));
    }

    [SkippableFact]
    public async Task A_batch_of_500_is_stored_and_posting_it_again_updates_instead_of_duplicating()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var client = await WithToken(factory, session, "ingest:write");
        var prefix = $"it-{Guid.NewGuid():N}";

        var first = await Json(await client.PostAsJsonAsync("/api/ingest/daily-activity", Days(prefix, 500)));
        var second = await Json(await client.PostAsJsonAsync("/api/ingest/daily-activity", Days(prefix, 500, steps: 9000)));

        Assert.Equal(500, first.GetProperty("created").GetInt32());
        Assert.Equal(0, first.GetProperty("failures").GetArrayLength());
        Assert.Equal(0, second.GetProperty("created").GetInt32());
        Assert.Equal(500, second.GetProperty("updated").GetInt32());
        Assert.Equal(500, await StoredCount(factory, prefix));
    }

    [SkippableFact]
    public async Task An_invalid_record_is_reported_with_index_and_reason_while_the_rest_is_stored()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        var prefix = $"it-{Guid.NewGuid():N}";
        var batch = Days(prefix, 3);
        batch[1] = new { source = "HealthConnect", externalId = $"{prefix}-bad", date = "2020-01-05", steps = -10 };

        var body = await Json(await session.PostAsJsonAsync("/api/ingest/daily-activity", batch));

        Assert.Equal(2, body.GetProperty("created").GetInt32());
        var failure = Assert.Single(body.GetProperty("failures").EnumerateArray());
        Assert.Equal(1, failure.GetProperty("index").GetInt32());
        Assert.Contains("negative", failure.GetProperty("reason").GetString(), StringComparison.Ordinal);
        Assert.Equal(2, await StoredCount(factory, prefix));
    }

    [SkippableFact]
    public async Task Sleep_heart_and_body_endpoints_store_their_records()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var client = await WithToken(factory, session, "ingest:write");
        var id = Guid.NewGuid().ToString("N");

        var sleep = await Json(await client.PostAsJsonAsync("/api/ingest/sleep", new[]
        {
            new { source = "Oura", externalId = id, start = "2020-02-01T23:30:00+01:00", end = "2020-02-02T07:10:00+01:00", deepMin = 80, lightMin = 250, remMin = 90 },
        }));
        var heart = await Json(await client.PostAsJsonAsync("/api/ingest/heart", new[]
        {
            new { source = "Garmin", externalId = id, date = "2020-02-02", restingHr = 51, hrvRmssdMs = 64.2m },
        }));
        var body = await Json(await client.PostAsJsonAsync("/api/ingest/body", new[]
        {
            new { date = "1950-01-01", weightKg = 80.4m, bodyFatPct = (decimal?)17.5m },
        }));

        Assert.Equal(1, sleep.GetProperty("created").GetInt32());
        Assert.Equal(1, heart.GetProperty("created").GetInt32());
        Assert.Equal(1, body.GetProperty("created").GetInt32() + body.GetProperty("updated").GetInt32());

        using var scope = factory.Services.CreateScope();
        var ctx = scope.ServiceProvider.GetRequiredService<DomainDbContext>();
        var stored = await ctx.Set<SleepSession>().SingleAsync(s => s.ExternalId == id);
        Assert.Equal(new DateOnly(2020, 2, 2), stored.Date);
        Assert.Equal(420, stored.AsleepMin);

        var read = await Json(await session.GetAsync("/api/health?from=2020-02-02&to=2020-02-02"));
        var night = read.GetProperty("sleep").EnumerateArray().Single(n => n.GetProperty("endUtc").GetDateTime() == new DateTime(2020, 2, 2, 6, 10, 0, DateTimeKind.Utc));
        Assert.Equal("23:30:00", night.GetProperty("bedtime").GetString());
        Assert.Equal("07:10:00", night.GetProperty("wakeTime").GetString());
    }

    [SkippableFact]
    public async Task Without_a_token_it_is_401_and_with_the_wrong_scope_403()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        using var anonymous = factory.NewClient();
        using var readWrite = await WithToken(factory, session, "read", "write");
        using var ingest = await WithToken(factory, session, "ingest:write");
        var batch = Days($"it-{Guid.NewGuid():N}", 1);

        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsJsonAsync("/api/ingest/daily-activity", batch)).StatusCode);
        foreach (var path in new[] { "daily-activity", "sleep", "heart", "body" })
            Assert.Equal(HttpStatusCode.Forbidden, (await readWrite.PostAsJsonAsync($"/api/ingest/{path}", Array.Empty<object>())).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ingest.PostAsJsonAsync("/api/ingest/daily-activity", batch)).StatusCode);
    }

    [SkippableFact]
    public async Task With_health_data_turned_off_ingest_answers_409_and_stores_nothing()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var session = await SignedIn(factory);
        var prefix = $"it-{Guid.NewGuid():N}";

        (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { healthData = false } })).EnsureSuccessStatusCode();
        try
        {
            var response = await session.PostAsJsonAsync("/api/ingest/daily-activity", Days(prefix, 2));
            Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
            Assert.Equal(0, await StoredCount(factory, prefix));
        }
        finally
        {
            (await session.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { healthData = true } })).EnsureSuccessStatusCode();
        }
    }
}

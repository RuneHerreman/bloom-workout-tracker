using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.Extensions.DependencyInjection;

namespace IntegrationTests;

/// <summary>Routes (#47) against real Postgres and the real HTTP pipeline: processing on save, the two endpoints, the backfill job.</summary>
[Collection(PostgresCollection.Name)]
public sealed class RouteTests(PostgresFixture db)
{
    private static readonly string Fixture = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "Fixtures", "run-with-hr.gpx"));

    private static string GzipBase64(string xml)
    {
        using var ms = new MemoryStream();
        using (var gz = new GZipStream(ms, CompressionLevel.Optimal, leaveOpen: true)) gz.Write(Encoding.UTF8.GetBytes(xml));
        return Convert.ToBase64String(ms.ToArray());
    }

    private static object Workout(string name, string? gpx, DateTime at) => new
    {
        name,
        loggedAt = at,
        exercises = new[]
        {
            new
            {
                exerciseId = Guid.NewGuid(),
                order = 0,
                gpxData = gpx,
                sets = new[] { new { type = "Cardio", order = 0, duration = "01:00:00", distance = 10m, distanceUnit = "Km" } },
            },
        },
    };

    private static async Task<HttpClient> SignedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();
        return client;
    }

    private static async Task<Guid> Created(HttpResponseMessage response)
    {
        response.EnsureSuccessStatusCode();
        return (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("loggedWorkoutId").GetGuid();
    }

    [SkippableFact]
    public async Task A_saved_gpx_is_processed_and_served_as_streams_and_polylines_and_goes_with_the_workout()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedIn(factory);
        var tag = Guid.NewGuid().ToString("N")[..8];
        var sport = $"Route test {tag}";
        var at = new DateTime(2025, 6, 7, 9, 0, 0, DateTimeKind.Utc);

        var good = await Created(await client.PostAsJsonAsync("/api/logs", Workout(sport, GzipBase64(Fixture), at)));
        var broken = await Created(await client.PostAsJsonAsync("/api/logs", Workout(sport + " broken", "<gpx>broken", at.AddHours(3))));
        try
        {
            var streams = await client.GetAsync($"/api/routes/{good}/streams");
            Assert.Equal(HttpStatusCode.OK, streams.StatusCode);
            var body = await streams.Content.ReadFromJsonAsync<JsonElement>();
            var count = body.GetProperty("count").GetInt32();
            Assert.InRange(body.GetProperty("stats").GetProperty("distanceM").GetDouble(), 10446.1 * 0.99, 10446.1 * 1.01);
            Assert.Equal(178, body.GetProperty("stats").GetProperty("maxHr").GetInt32());
            foreach (var channel in new[] { "distanceM", "timeS", "lat", "lon", "eleM", "hr", "cadence", "powerW", "speedMps" })
                Assert.Equal(count, body.GetProperty(channel).GetArrayLength());

            // The workout with an unreadable file is saved all the same; it just has no route.
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/logs/{broken}")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/routes/{broken}/streams")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/routes/{Guid.NewGuid()}/streams")).StatusCode);

            var polylines = await client.GetFromJsonAsync<JsonElement>($"/api/routes/polylines?from=2025-06-07&to=2025-06-07&sport={Uri.EscapeDataString(sport.ToUpperInvariant())}");
            var routes = polylines.GetProperty("routes");
            Assert.Equal(1, routes.GetArrayLength());
            Assert.Equal(good, routes[0].GetProperty("workoutId").GetGuid());
            Assert.False(string.IsNullOrEmpty(routes[0].GetProperty("polyline").GetString()));

            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/routes/polylines?from=2025-06-08&to=2025-06-07")).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/routes/polylines?to=2025-06-07")).StatusCode);
            using var anonymous = factory.NewClient();
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync($"/api/routes/{good}/streams")).StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/routes/polylines?from=2025-06-07&to=2025-06-07")).StatusCode);

            // Deleting the workout removes its derived data.
            Assert.True((await client.DeleteAsync($"/api/logs/{good}")).IsSuccessStatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/routes/{good}/streams")).StatusCode);
        }
        finally
        {
            await client.DeleteAsync($"/api/logs/{good}");
            await client.DeleteAsync($"/api/logs/{broken}");
        }
    }

    [SkippableFact]
    public async Task A_route_round_trips_through_the_database_and_lists_only_what_a_heatmap_needs()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var workout = LoggedWorkout.Create(user.Id, "Round trip",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)], Fixture)],
            loggedAt: new DateTime(2025, 2, 3, 8, 0, 0, DateTimeKind.Utc));
        var analysis = RouteAnalyzer.Analyze(TrackParser.Parse(Fixture));
        var route = ActivityRoute.CreateProcessed(user.Id, workout.Id, "Outdoor Run", workout.LoggedAt, WorkoutRouteSync.Hash(Fixture),
            new DateTime(2025, 2, 3, 9, 0, 0, DateTimeKind.Utc), analysis.Stats, analysis.Polyline, analysis.Streams);
        await TestData.Save(db, async ctx =>
        {
            await new LoggedWorkoutRepository(ctx).Save(workout);
            await new ActivityRouteRepository(ctx).Save(route);
        });

        await using var ctx = db.NewDomainContext();
        var repo = new ActivityRouteRepository(ctx);
        var loaded = (await repo.ByWorkout(workout.Id)).Value;

        Assert.Equal(route.Id, loaded.Id);
        Assert.Equal(RouteStatus.Processed, loaded.Status);
        Assert.Equal(analysis.Stats, loaded.Stats);
        Assert.Equal(analysis.Polyline, loaded.Polyline);
        Assert.Equal(analysis.Streams.Count, loaded.Streams!.Count);
        Assert.Equal(analysis.Streams.DistanceM, loaded.Streams.DistanceM);
        Assert.Equal(analysis.Streams.Hr, loaded.Streams.Hr);
        Assert.Equal(analysis.Streams.TimeS, loaded.Streams.TimeS);
        Assert.Equal(analysis.Streams.Lat, loaded.Streams.Lat);

        var listed = await repo.Polylines(user.Id, new DateTime(2025, 2, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc), "outdoor run");
        var item = Assert.Single(listed);
        Assert.Equal(workout.Id.Value, item.WorkoutId);
        Assert.Equal(analysis.Stats.DistanceM, item.DistanceM);
        Assert.Empty(await repo.Polylines(user.Id, new DateTime(2025, 2, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc), "Road Cycling"));
        // "_" and "%" in a sport name are literal, not wildcards.
        Assert.Empty(await repo.Polylines(user.Id, new DateTime(2025, 2, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc), "Outdoor_Run"));
        Assert.Empty(await repo.Polylines(user.Id, new DateTime(2025, 2, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc), "%"));
    }

    [SkippableFact]
    public async Task An_unprocessable_route_round_trips_without_stats_or_streams()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var workout = LoggedWorkout.Create(user.Id, "Broken file",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)], "<gpx>broken")]);
        var route = ActivityRoute.CreateUnprocessable(user.Id, workout.Id, "Outdoor Run", workout.LoggedAt, "ABC", DateTime.UtcNow, "The file isn't valid XML.");
        await TestData.Save(db, async ctx =>
        {
            await new LoggedWorkoutRepository(ctx).Save(workout);
            await new ActivityRouteRepository(ctx).Save(route);
        });

        await using var ctx = db.NewDomainContext();
        var loaded = (await new ActivityRouteRepository(ctx).ByWorkout(workout.Id)).Value;

        Assert.Equal(RouteStatus.Unprocessable, loaded.Status);
        Assert.Equal("The file isn't valid XML.", loaded.FailureReason);
        Assert.Null(loaded.Stats);
        Assert.Null(loaded.Streams);
        Assert.Null(loaded.Polyline);
    }

    [SkippableFact]
    public async Task The_backfill_processes_workouts_saved_before_routes_existed_and_a_second_run_finds_nothing()
    {
        db.SkipIfUnavailable();
        var user = TestData.NewUser();
        var exercise = TestData.NewExercise(user.Id);
        var withGpx = new List<LoggedWorkout>();
        for (var i = 0; i < 3; i++)
            withGpx.Add(LoggedWorkout.Create(user.Id, $"Legacy {i}",
                [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)], i == 0 ? Fixture : GzipBase64(Fixture))],
                loggedAt: new DateTime(2025, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddDays(i)));
        var broken = LoggedWorkout.Create(user.Id, "Legacy broken",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)], "<gpx>broken")]);
        var noGpx = LoggedWorkout.Create(user.Id, "Legacy no gpx",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)])]);
        await using var factory = new BloomApiFactory(db);
        _ = factory.Server; // starts the app (and migrates / seeds its database)
        await SaveInAppDatabase(factory, user, exercise, withGpx.Append(broken).Append(noGpx).ToList());

        async Task<int> RunBackfill()
        {
            using var scope = factory.Services.CreateScope();
            var job = scope.ServiceProvider.GetServices<IScheduledJob>().OfType<BackfillRoutes>().Single();
            return await job.Process(1000, CancellationToken.None);
        }

        var first = await RunBackfill();
        var second = await RunBackfill();

        Assert.True(first >= 4, $"processed {first}");
        Assert.Equal(0, second);
        using var verify = factory.Services.CreateScope();
        var routes = verify.ServiceProvider.GetRequiredService<IActivityRouteRepository>();
        foreach (var w in withGpx)
            Assert.Equal(RouteStatus.Processed, (await routes.ByWorkout(w.Id)).Value.Status);
        Assert.Equal(RouteStatus.Unprocessable, (await routes.ByWorkout(broken.Id)).Value.Status);
        Assert.False((await routes.ByWorkout(noGpx.Id)).HasValue);
    }

    /// <summary>The API factory has its own database (bloom_api); put the legacy rows there, as if saved by an older version.</summary>
    private static async Task SaveInAppDatabase(BloomApiFactory factory, User user, Exercise exercise, List<LoggedWorkout> workouts)
    {
        using var scope = factory.Services.CreateScope();
        var ctx = scope.ServiceProvider.GetRequiredService<DomainDbContext>();
        ctx.Users.Add(user);
        ctx.Exercises.Add(exercise);
        ctx.LoggedWorkouts.AddRange(workouts);
        await ctx.SaveChangesAsync();
    }
}

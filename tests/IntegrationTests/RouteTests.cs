using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Routes;
using Bloom.Domain.Exercises;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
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
            Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.GetAsync($"/api/routes/{broken}/streams")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/routes/{Guid.NewGuid()}/streams")).StatusCode);

            var polylines = await client.GetFromJsonAsync<JsonElement>($"/api/routes/polylines?from=2025-06-07&to=2025-06-07&sport={Uri.EscapeDataString(sport.ToUpperInvariant())}");
            var routes = polylines.GetProperty("routes");
            Assert.Equal(1, routes.GetArrayLength());
            Assert.Equal(good, routes[0].GetProperty("workoutId").GetGuid());
            Assert.False(string.IsNullOrEmpty(routes[0].GetProperty("polyline").GetString()));

            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/routes/polylines?from=2025-06-08&to=2025-06-07")).StatusCode);
            // No start is all of your history; without an end it is refused.
            Assert.Equal(good, (await client.GetFromJsonAsync<JsonElement>("/api/routes/polylines?to=2025-06-07")).GetProperty("routes")[0].GetProperty("workoutId").GetGuid());
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/routes/polylines?from=2025-06-07")).StatusCode);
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

        var listed = await repo.Polylines(user.Id, WorkoutKinds.Workout, new DateTime(2025, 2, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc), "outdoor run");
        var item = Assert.Single(listed);
        Assert.Equal(workout.Id.Value, item.WorkoutId);
        Assert.Equal(analysis.Stats.DistanceM, item.DistanceM);
        Assert.Empty(await repo.Polylines(user.Id, WorkoutKinds.Workout, new DateTime(2025, 2, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc), "Road Cycling"));
        // "_" and "%" in a sport name are literal, not wildcards.
        Assert.Empty(await repo.Polylines(user.Id, WorkoutKinds.Workout, new DateTime(2025, 2, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc), "Outdoor_Run"));
        Assert.Empty(await repo.Polylines(user.Id, WorkoutKinds.Workout, new DateTime(2025, 2, 1, 0, 0, 0, DateTimeKind.Utc), new DateTime(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc), "%"));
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
        // The track's distance replaced the typed 1 km, and it was stored.
        var workouts = verify.ServiceProvider.GetRequiredService<ILoggedWorkoutRepository>();
        Assert.InRange((await workouts.ById(withGpx[0].Id)).Value.LoggedExercises[0].Sets[0].Distance!.Value, 10.4m, 10.5m);
    }

    [SkippableFact]
    public async Task Borrowed_heart_rate_round_trips_marked_and_a_route_that_has_it_is_not_looked_up_again()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var workout = LoggedWorkout.Create(user.Id, "No heart rate",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)], Fixture)],
            loggedAt: new DateTime(2025, 2, 3, 8, 0, 0, DateTimeKind.Utc));
        var analysis = RouteAnalyzer.Analyze(TrackParser.Parse(Fixture));
        var route = ActivityRoute.CreateProcessed(user.Id, workout.Id, "Outdoor Run", workout.LoggedAt, WorkoutRouteSync.Hash(Fixture),
            new DateTime(2025, 2, 3, 9, 0, 0, DateTimeKind.Utc), analysis.Stats with { AvgHr = null, MaxHr = null }, analysis.Polyline, analysis.Streams with { Hr = null });
        await TestData.Save(db, async ctx =>
        {
            await new LoggedWorkoutRepository(ctx).Save(workout);
            await new ActivityRouteRepository(ctx).Save(route);
        });
        var retryBefore = new DateTime(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc);

        await using (var ctx = db.NewDomainContext())
        {
            var repo = new ActivityRouteRepository(ctx);
            var waiting = Assert.Single(await repo.NeedingHeartRate(user.Id, retryBefore, 10));
            Assert.NotNull(waiting.Stats!.StartedAtUtc);
            waiting.SubstituteHeartRate([.. Enumerable.Repeat<int?>(150, waiting.Streams!.Count)], HeartRateSource.GoogleHealth, retryBefore);
            await repo.Save(waiting);
            await ctx.SaveChangesAsync();
        }

        await using var verify = db.NewDomainContext();
        var verifyRepo = new ActivityRouteRepository(verify);
        var loaded = (await verifyRepo.ByWorkout(workout.Id)).Value;
        Assert.Equal(HeartRateSource.GoogleHealth, loaded.HeartRateSource);
        Assert.All(loaded.Streams!.Hr!, h => Assert.Equal(150, h));
        Assert.Equal((150.0, 150), (loaded.Stats!.AvgHr, loaded.Stats.MaxHr));
        Assert.Empty(await verifyRepo.NeedingHeartRate(user.Id, retryBefore.AddYears(1), 10));
    }

    [SkippableFact]
    public async Task Zones_set_over_the_api_count_time_in_zone_for_new_and_old_activities_and_a_recount_catches_up_after_a_change()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedIn(factory);
        var at = new DateTime(2025, 7, 7, 9, 0, 0, DateTimeKind.Utc);
        var first = await Created(await client.PostAsJsonAsync("/api/logs", Workout("Zones before", GzipBase64(Fixture), at)));
        var second = await Created(await client.PostAsJsonAsync("/api/logs", Workout("Zones before 2", Fixture, at.AddDays(1))));
        try
        {
            // Nothing set by hand: activities are already measured in the automatic zones (the automatic-zones job may
            // have saved them already, so "none yet" and "automatic" both count).
            var empty = await client.GetFromJsonAsync<JsonElement>("/api/users/me/heart-rate-zones");
            var stored = empty.GetProperty("zones");
            Assert.True(stored.ValueKind == JsonValueKind.Null || stored.GetProperty("method").GetString() == "Automatic", stored.ToString());
            Assert.True(empty.GetProperty("automatic").GetProperty("maxHr").GetInt32() >= 150);
            Assert.Equal(4, empty.GetProperty("automatic").GetProperty("upperBounds").GetArrayLength());
            var plain = await client.GetFromJsonAsync<JsonElement>($"/api/routes/{first}/streams");
            Assert.Equal("Automatic", plain.GetProperty("zones").GetProperty("method").GetString());
            Assert.Equal(JsonValueKind.Array, plain.GetProperty("zoneSeconds").ValueKind);

            // Bad input is a 400, nothing is saved.
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/users/me/heart-rate-zones", new { method = "HeartRateReserve", maxHr = 190 })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/users/me/heart-rate-zones", new { method = "MaxHr", maxHr = 190, upperBounds = new[] { 100, 90, 150, 170 } })).StatusCode);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.PutAsJsonAsync("/api/users/me/heart-rate-zones", new { method = "MaxHr", maxHr = 900 })).StatusCode);

            var saved = await client.PutAsJsonAsync("/api/users/me/heart-rate-zones", new { method = "MaxHr", maxHr = 190 });
            saved.EnsureSuccessStatusCode();
            var zones = (await saved.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("zones");
            Assert.Equal([114, 133, 152, 171], zones.GetProperty("upperBounds").EnumerateArray().Select(e => e.GetInt32()));
            Assert.Equal("MaxHr", (await client.GetFromJsonAsync<JsonElement>("/api/users/me/heart-rate-zones")).GetProperty("zones").GetProperty("method").GetString());

            // Counted on the spot from the new zones, adding up to moving time.
            var counted = await client.GetFromJsonAsync<JsonElement>($"/api/routes/{first}/streams");
            var seconds = counted.GetProperty("zoneSeconds").EnumerateArray().Select(e => e.GetDouble()).ToArray();
            Assert.Equal(5, seconds.Length);
            Assert.Equal(counted.GetProperty("stats").GetProperty("movingSeconds").GetDouble(), seconds.Sum(), 1);

            async Task<int> Recount()
            {
                using var scope = factory.Services.CreateScope();
                return await scope.ServiceProvider.GetServices<IScheduledJob>().OfType<RecalculateZoneTimes>().Single().Process(1000, CancellationToken.None);
            }

            // The background recount stores it for every activity (of the whole test database, hence >=), once.
            Assert.True(await Recount() >= 2);
            Assert.Equal(0, await Recount());
            using (var verify = factory.Services.CreateScope())
            {
                var routes = verify.ServiceProvider.GetRequiredService<IActivityRouteRepository>();
                foreach (var id in new[] { first, second })
                {
                    var route = (await routes.ByWorkout(Bloom.Domain.Shared.EntityId.New<LoggedWorkoutId>(id))).Value;
                    Assert.Equal("114-133-152-171", route.ZoneTimes!.Fingerprint);
                }
            }

            // Edited bounds: recounted again; removing your own zones goes back to automatic ones, and recounts with those.
            (await client.PutAsJsonAsync("/api/users/me/heart-rate-zones", new { method = "MaxHr", maxHr = 190, upperBounds = new[] { 120, 140, 160, 175 } })).EnsureSuccessStatusCode();
            Assert.True(await Recount() >= 2);
            Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/users/me/heart-rate-zones")).StatusCode);
            var automatic = (await client.GetFromJsonAsync<JsonElement>("/api/users/me/heart-rate-zones")).GetProperty("zones");
            Assert.Equal("Automatic", automatic.GetProperty("method").GetString());
            Assert.True(await Recount() >= 2);
            using var after = factory.Services.CreateScope();
            Assert.Equal(string.Join('-', automatic.GetProperty("upperBounds").EnumerateArray().Select(e => e.GetInt32())),
                (await after.ServiceProvider.GetRequiredService<IActivityRouteRepository>()
                    .ByWorkout(Bloom.Domain.Shared.EntityId.New<LoggedWorkoutId>(first))).Value.ZoneTimes!.Fingerprint);

            using var anonymous = factory.NewClient();
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/users/me/heart-rate-zones")).StatusCode);
        }
        finally
        {
            await client.DeleteAsync("/api/users/me/heart-rate-zones");
            await client.DeleteAsync($"/api/logs/{first}");
            await client.DeleteAsync($"/api/logs/{second}");
        }
    }

    [SkippableFact]
    public async Task Weather_round_trips_and_only_outdoor_routes_without_it_are_listed()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var analysis = RouteAnalyzer.Analyze(TrackParser.Parse(Fixture));
        var workouts = Enumerable.Range(0, 3).Select(i => LoggedWorkout.Create(user.Id, $"W{i}",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)], Fixture)])).ToList();
        ActivityRoute Route(LoggedWorkout w, string sport) => ActivityRoute.CreateProcessed(user.Id, w.Id, sport, w.LoggedAt,
            WorkoutRouteSync.Hash(Fixture), DateTime.UtcNow, analysis.Stats, analysis.Polyline, analysis.Streams);
        var done = Route(workouts[0], "Outdoor Run");
        var weather = RouteWeather.Create(18.4, 16.2, 70, 4.2, 225, 0.3);
        done.RecordWeather(weather, DateTime.UtcNow);
        await TestData.Save(db, async ctx =>
        {
            foreach (var w in workouts) await new LoggedWorkoutRepository(ctx).Save(w);
            var repo = new ActivityRouteRepository(ctx);
            await repo.Save(done);
            await repo.Save(Route(workouts[1], "Outdoor Run"));
            await repo.Save(Route(workouts[2], "Indoor Cycling"));
        });

        await using var ctx = db.NewDomainContext();
        var routes = new ActivityRouteRepository(ctx);

        Assert.Equal(weather, (await routes.ByWorkout(workouts[0].Id)).Value.Weather);
        Assert.Equal(weather, (await routes.EffortsOf(user.Id, WorkoutKinds.Workout)).Single(e => e.WorkoutId == workouts[0].Id.Value).Weather);
        var needing = await routes.NeedingWeather(user.Id, DateTime.UtcNow, DateTime.UtcNow.AddHours(-1), 10);
        Assert.Equal(workouts[1].Id, Assert.Single(needing).LoggedWorkoutId);
    }

    [SkippableFact]
    public async Task Time_in_zone_round_trips_and_only_routes_counted_with_other_bounds_need_a_recount()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var analysis = RouteAnalyzer.Analyze(TrackParser.Parse(Fixture));
        var zones = HeartRateZones.Create(HeartRateZoneMethod.MaxHr, 190, null, null);
        var counted = LoggedWorkout.Create(user.Id, "Counted",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)], Fixture)]);
        var stale = LoggedWorkout.Create(user.Id, "Stale",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)], Fixture)]);
        var never = LoggedWorkout.Create(user.Id, "Never",
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)], Fixture)]);
        ActivityRoute Route(LoggedWorkout w) => ActivityRoute.CreateProcessed(user.Id, w.Id, "Outdoor Run", w.LoggedAt,
            WorkoutRouteSync.Hash(Fixture), DateTime.UtcNow, analysis.Stats, analysis.Polyline, analysis.Streams);
        var routeCounted = Route(counted);
        routeCounted.SetZoneTimes(ZoneTimeCalculator.Calculate(analysis.Streams, analysis.Stats, zones));
        var routeStale = Route(stale);
        routeStale.SetZoneTimes(ZoneTimes.Create("100-120-140-160", [1, 2, 3, 4, 5]));
        await TestData.Save(db, async ctx =>
        {
            foreach (var w in new[] { counted, stale, never }) await new LoggedWorkoutRepository(ctx).Save(w);
            var repo = new ActivityRouteRepository(ctx);
            await repo.Save(routeCounted);
            await repo.Save(routeStale);
            await repo.Save(Route(never));
        });

        await using var ctx = db.NewDomainContext();
        var routes = new ActivityRouteRepository(ctx);

        var loaded = (await routes.ByWorkout(counted.Id)).Value.ZoneTimes!;
        Assert.Equal(zones.Fingerprint, loaded.Fingerprint);
        Assert.Equal(routeCounted.ZoneTimes!.Seconds, loaded.Seconds);
        var needing = await routes.NeedingZoneTimes(user.Id, zones.Fingerprint, 10);
        Assert.Equal(new[] { stale.Id.Value, never.Id.Value }.Order(), needing.Select(r => r.LoggedWorkoutId.Value).Order());
        Assert.Equal(new[] { counted.Id.Value, stale.Id.Value }.Order(), (await routes.NeedingZoneTimes(user.Id, null, 10)).Select(r => r.LoggedWorkoutId.Value).Order());
        Assert.Single(await routes.NeedingZoneTimes(user.Id, zones.Fingerprint, 1));
        Assert.Equal(178, (await routes.HeartRatePeaks(user.Id, WorkoutKinds.Workout)).Max(p => p.MaxHr));
        Assert.All(await routes.HeartRatePeaks(user.Id, WorkoutKinds.Workout), p => Assert.Null(p.SessionRpe));

        // Rated afterwards, the peak carries how hard the session was; that is what may lower the automatic max.
        await TestData.Save(db, async save =>
        {
            var workouts = new LoggedWorkoutRepository(save);
            var workout = (await workouts.ById(counted.Id)).Value;
            workout.RateSession(SessionRpe.Create(9));
            await workouts.Save(workout);
        });
        Assert.Equal(9, Assert.Single(await routes.HeartRatePeaks(user.Id, WorkoutKinds.Workout), p => p.SessionRpe is not null).SessionRpe);
        Assert.Equal(3, (await routes.OfSport(user.Id, routeCounted.Sport)).Count);
    }

    [SkippableFact]
    public async Task Best_efforts_round_trip_and_only_routes_without_current_efforts_need_a_calculation()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var analysis = RouteAnalyzer.Analyze(TrackParser.Parse(Fixture));
        LoggedWorkout NewWorkout(string name, DateTime at) => LoggedWorkout.Create(user.Id, name,
            [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(5), 1m, DistanceUnit.Km)], Fixture)], loggedAt: at);
        ActivityRoute Route(LoggedWorkout w) => ActivityRoute.CreateProcessed(user.Id, w.Id, "Outdoor Run", w.LoggedAt,
            WorkoutRouteSync.Hash(Fixture), DateTime.UtcNow, analysis.Stats, analysis.Polyline, analysis.Streams);

        var calculated = NewWorkout("Calculated", new DateTime(2025, 3, 1, 0, 0, 0, DateTimeKind.Utc));
        var empty = NewWorkout("Nothing to find", new DateTime(2025, 3, 2, 0, 0, 0, DateTimeKind.Utc));
        var never = NewWorkout("Never calculated", new DateTime(2025, 3, 3, 0, 0, 0, DateTimeKind.Utc));
        var routeCalculated = Route(calculated);
        routeCalculated.SetBestEfforts(BestEffortCalculator.Calculate("Outdoor Run", analysis.Streams));
        var routeEmpty = Route(empty);
        routeEmpty.SetBestEfforts(BestEfforts.Create(BestEffortCalculator.Version, "None", []));
        await TestData.Save(db, async ctx =>
        {
            foreach (var w in new[] { calculated, empty, never }) await new LoggedWorkoutRepository(ctx).Save(w);
            var repo = new ActivityRouteRepository(ctx);
            await repo.Save(routeCalculated);
            await repo.Save(routeEmpty);
            await repo.Save(Route(never));
        });

        await using var ctx = db.NewDomainContext();
        var routes = new ActivityRouteRepository(ctx);

        var loaded = (await routes.ByWorkout(calculated.Id)).Value.BestEfforts!;
        Assert.Equal(routeCalculated.BestEfforts!.Efforts.Select(e => e.Key), loaded.Efforts.Select(e => e.Key));
        Assert.Equal(routeCalculated.BestEfforts.Efforts[0], loaded.Efforts[0]);
        Assert.Equal(["400m", "1k", "1mi", "3k", "2mi", "5k", "10k"], loaded.Efforts.Select(e => e.Key));
        Assert.Empty((await routes.ByWorkout(empty.Id)).Value.BestEfforts!.Efforts);

        // Missing efforts are listed for the job; calculated and "nothing to find" ones are not, until the algorithm version is bumped.
        var needing = (await routes.NeedingBestEfforts(user.Id, BestEffortCalculator.Version, 10)).Select(r => r.LoggedWorkoutId.Value).Order();
        Assert.Equal(new[] { never.Id.Value }.Order(), needing);
        var afterBump = (await routes.NeedingBestEfforts(user.Id, BestEffortCalculator.Version + 1, 10)).Select(r => r.LoggedWorkoutId.Value).Order();
        Assert.Equal(new[] { calculated.Id.Value, empty.Id.Value, never.Id.Value }.Order(), afterBump);

        // The read side lists only routes that have efforts, without their streams.
        var all = await routes.BestEffortsOf(user.Id, WorkoutKinds.Workout);
        var item = Assert.Single(all);
        Assert.Equal(calculated.Id.Value, item.WorkoutId);
        Assert.Equal(7, item.Efforts.Count);
    }

    [SkippableFact]
    public async Task Best_efforts_are_found_on_save_served_over_the_api_and_flag_prs_and_the_job_catches_up()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = await SignedIn(factory);
        var older = await Created(await client.PostAsJsonAsync("/api/logs", Workout("Outdoor Run", GzipBase64(Fixture), new DateTime(2025, 8, 1, 9, 0, 0, DateTimeKind.Utc))));
        var newer = await Created(await client.PostAsJsonAsync("/api/logs", Workout("Outdoor Run", GzipBase64(Fixture), new DateTime(2025, 8, 8, 9, 0, 0, DateTimeKind.Utc))));
        var ride = await Created(await client.PostAsJsonAsync("/api/logs", Workout("Road Cycling", GzipBase64(Fixture), new DateTime(2025, 8, 9, 9, 0, 0, DateTimeKind.Utc))));
        try
        {
            var body = await client.GetFromJsonAsync<JsonElement>($"/api/routes/{older}/best-efforts");
            var efforts = body.GetProperty("efforts").EnumerateArray().ToList();
            Assert.Equal(["400m", "1k", "1mi", "3k", "2mi", "5k", "10k"], efforts.Select(e => e.GetProperty("key").GetString()));
            var fiveK = efforts.Single(e => e.GetProperty("key").GetString() == "5k");
            Assert.Equal(5000, fiveK.GetProperty("distanceM").GetDouble());
            Assert.InRange(fiveK.GetProperty("durationS").GetDouble(), 1200, 2400);
            Assert.True(fiveK.GetProperty("startDistanceM").GetDouble() <= 10446 - 5000 + 20);
            Assert.True(fiveK.GetProperty("startIndex").GetInt32() < fiveK.GetProperty("endIndex").GetInt32());
            Assert.Equal("Distance", fiveK.GetProperty("kind").GetString());

            // The same file twice: the second run only ties, so it is not a PR.
            var again = await client.GetFromJsonAsync<JsonElement>($"/api/routes/{newer}/best-efforts");
            Assert.All(again.GetProperty("efforts").EnumerateArray(), e => Assert.False(e.GetProperty("isPr").GetBoolean()));

            // A ride over a power file gets power efforts instead (the fixture has a power meter and lasts an hour).
            var rideEfforts = (await client.GetFromJsonAsync<JsonElement>($"/api/routes/{ride}/best-efforts")).GetProperty("efforts").EnumerateArray()
                .Select(e => e.GetProperty("key").GetString()).ToList();
            Assert.Contains("power-5m", rideEfforts);
            Assert.DoesNotContain("5k", rideEfforts);

            var records = await client.GetFromJsonAsync<JsonElement>("/api/routes/best-efforts");
            var five = records.GetProperty("records").EnumerateArray().Single(r => r.GetProperty("key").GetString() == "5k");
            Assert.Equal("5 km", five.GetProperty("label").GetString());
            Assert.True(five.GetProperty("activities").GetInt32() >= 2);
            Assert.True(five.GetProperty("best").GetProperty("effort").GetProperty("isRecord").GetBoolean());
            Assert.True(five.GetProperty("progression").GetArrayLength() >= 1);

            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/routes/{Guid.NewGuid()}/best-efforts")).StatusCode);
            using var anonymous = factory.NewClient();
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync($"/api/routes/{older}/best-efforts")).StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/routes/best-efforts")).StatusCode);

            // The job has nothing to do for routes that already carry their efforts.
            using var scope = factory.Services.CreateScope();
            var job = scope.ServiceProvider.GetServices<IScheduledJob>().OfType<RecalculateBestEfforts>().Single();
            await job.Process(1000, CancellationToken.None);
            Assert.Equal(0, await job.Process(1000, CancellationToken.None));
        }
        finally
        {
            await client.DeleteAsync($"/api/logs/{older}");
            await client.DeleteAsync($"/api/logs/{newer}");
            await client.DeleteAsync($"/api/logs/{ride}");
        }
    }

    [SkippableFact]
    public async Task Heart_rate_zones_round_trip_on_the_user()
    {
        db.SkipIfUnavailable();
        var user = TestData.NewUser();
        user.SetHeartRateZones(HeartRateZones.Create(HeartRateZoneMethod.HeartRateReserve, 190, 50, null, [130, 145, 160, 175]));
        await TestData.Save(db, ctx => new UserRepository(ctx).Save(user));

        await using var ctx = db.NewDomainContext();
        var loaded = (await new UserRepository(ctx).ById(user.Id)).Value.HeartRateZones!;

        Assert.True(loaded.SameAs(user.HeartRateZones));
    }

    [SkippableFact]
    public async Task Automatic_heart_rate_zones_round_trip_on_the_user()
    {
        db.SkipIfUnavailable();
        var user = TestData.NewUser();
        user.SetHeartRateZones(HeartRateZones.Create(HeartRateZoneMethod.Automatic, 186, 52, null));
        await TestData.Save(db, ctx => new UserRepository(ctx).Save(user));

        await using var ctx = db.NewDomainContext();
        var loaded = (await new UserRepository(ctx).ById(user.Id)).Value.HeartRateZones!;

        Assert.Equal(HeartRateZoneMethod.Automatic, loaded.Method);
        Assert.True(loaded.SameAs(user.HeartRateZones));
    }

    /// <summary>The API factory has its own database (bloom_api); put the legacy rows there, as if saved by an older version.</summary>
    [SkippableFact]
    public async Task The_automatic_zones_job_updates_a_user_without_inserting_them_again()
    {
        db.SkipIfUnavailable();
        var user = TestData.NewUser();
        var exercise = TestData.NewExercise(user.Id);
        await using var factory = new BloomApiFactory(db);
        _ = factory.Server;
        await SaveInAppDatabase(factory, user, exercise, []);

        using (var scope = factory.Services.CreateScope())
        {
            var job = scope.ServiceProvider.GetServices<IScheduledJob>().OfType<Bloom.Application.Users.RefreshAutomaticZones>().Single();
            Assert.True(await job.Process(CancellationToken.None) >= 1);
        }

        using var verify = factory.Services.CreateScope();
        var saved = (await verify.ServiceProvider.GetRequiredService<IUserRepository>().ById(user.Id)).Value;
        Assert.Equal(HeartRateZoneMethod.Automatic, saved.HeartRateZones!.Method);
    }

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

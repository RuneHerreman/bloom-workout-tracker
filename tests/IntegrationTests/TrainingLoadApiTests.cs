using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Bloom.Application.Routes;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Routes;
using Bloom.Domain.Routes.ValueObjects;
using Bloom.Infrastructure.Persistence.EntityFramework.Queries;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;

namespace IntegrationTests;

/// <summary>Training load (#87): over HTTP, and the reads behind it.</summary>
[Collection(PostgresCollection.Name)]
public class TrainingLoadApiTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task Training_load_covers_every_day_and_goes_away_with_the_module()
    {
        db.SkipIfUnavailable();
        await using var factory = new BloomApiFactory(db);
        using var client = factory.NewClient();
        const string Url = "/api/training-load?from=1999-11-01&to=1999-11-30";
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync(Url)).StatusCode);
        (await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword })).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/training-load?from=1999-11-01")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/training-load?from=1999-11-30&to=1999-11-01")).StatusCode);
        var load = (await client.GetFromJsonAsync<JsonElement>(Url)).GetProperty("load");
        Assert.Equal(30, load.GetProperty("days").GetArrayLength());
        Assert.True(load.GetProperty("building").GetBoolean());

        await Science(false);
        Assert.Equal(JsonValueKind.Null, (await client.GetFromJsonAsync<JsonElement>(Url)).GetProperty("load").ValueKind);
        await Science(true);

        async Task Science(bool on) =>
            (await client.PatchAsJsonAsync("/api/users/me/preferences", new { modules = new { trainingScience = on } })).EnsureSuccessStatusCode();
    }

    [SkippableFact]
    public async Task Sessions_are_summed_up_by_the_query()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var at = new DateTime(2026, 11, 1, 18, 0, 0, DateTimeKind.Utc);
        var mixed = LoggedWorkout.Create(user.Id, "Mixed",
            [
                LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 5, 100m, WeightUnit.Kg, 1), LoggedSet.CreateStrength(1, 5, 100m, WeightUnit.Kg, 1)]),
                LoggedExercise.Create(exercise.Id, 1, [LoggedSet.CreateCardio(0, new TimeSpan(1, 2, 30), null, null), LoggedSet.CreateCardio(1, null, 5m, DistanceUnit.Km)]),
            ], loggedAt: at, sessionRpe: SessionRpe.Create(7));
        var later = LoggedWorkout.Create(user.Id, "Later", [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateStrength(0, 5, 100m, WeightUnit.Kg, 1)])], loggedAt: at.AddDays(1));
        await TestData.Save(db, async ctx =>
        {
            await new LoggedWorkoutRepository(ctx).Save(mixed);
            await new LoggedWorkoutRepository(ctx).Save(later);
        });

        await using var ctx = db.NewQueryContext();
        var sessions = await new TrainingSessionsQuery(ctx).Fetch(user.Id.Value, at.AddDays(2));
        Assert.Equal([mixed.Id.Value, later.Id.Value], sessions.Select(s => s.WorkoutId));
        Assert.Equal((7, 2, 62.5, 1), (sessions[0].SessionRpe!.Value, sessions[0].StrengthSets, sessions[0].CardioMinutes, sessions[0].UntimedCardioSets));
        Assert.Equal((null, 1, 0.0, 0), (sessions[1].SessionRpe, sessions[1].StrengthSets, sessions[1].CardioMinutes, sessions[1].UntimedCardioSets));
        Assert.Single(await new TrainingSessionsQuery(ctx).Fetch(user.Id.Value, at.AddDays(1)));
    }

    [SkippableFact]
    public async Task A_routes_effort_reads_back_without_its_streams()
    {
        db.SkipIfUnavailable();
        var (user, exercise) = await TestData.SeedUserWithExercise(db);
        var workout = LoggedWorkout.Create(user.Id, "Run", [LoggedExercise.Create(exercise.Id, 0, [LoggedSet.CreateCardio(0, TimeSpan.FromMinutes(45), null, null)])]);
        var route = ActivityRoute.CreateProcessed(user.Id, workout.Id, "Run", workout.LoggedAt, WorkoutRouteSync.Hash("x"), DateTime.UtcNow,
            RouteStats.Create(5000, 2800, 2700, null, null, 150, 170, null, null), "poly",
            RouteStreams.Create([0, 5000], null, [50, 50.05], [4, 4], null, null, null, null, null));
        route.SetZoneTimes(ZoneTimes.Create("114-133-152-171", [0, 600, 1800, 300, 0]));
        await TestData.Save(db, async ctx =>
        {
            await new LoggedWorkoutRepository(ctx).Save(workout);
            await new ActivityRouteRepository(ctx).Save(route);
        });

        await using var ctx = db.NewDomainContext();
        var effort = Assert.Single(await new ActivityRouteRepository(ctx).EffortsOf(user.Id));
        Assert.Equal((workout.Id.Value, 2700.0, 2800.0, 150.0), (effort.WorkoutId, effort.MovingSeconds, effort.ElapsedSeconds, effort.AvgHr));
        Assert.Equal([0, 600, 1800, 300, 0], effort.ZoneTimes!.Seconds);
    }
}

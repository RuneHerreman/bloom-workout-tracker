using Bloom.Domain.Body;
using Bloom.Domain.Exercises.Enums;
using Bloom.Domain.Health;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.ValueObjects;
using Bloom.Domain.Nutrition;
using Bloom.Domain.Nutrition.ValueObjects;
using Bloom.Domain.Reviews;
using Bloom.Domain.Shared.ValueObjects;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Domain.WorkoutTemplates;
using Bloom.Infrastructure.Persistence.EntityFramework.Repositories;
using Microsoft.EntityFrameworkCore;

namespace IntegrationTests;

/// <summary>Driven-adapter contract for the User repositories: save + reload through a new context gives back what was saved.</summary>
[Collection(PostgresCollection.Name)]
public sealed class UserRepositoryTests(PostgresFixture db)
{
    [SkippableFact]
    public async Task User_round_trips_and_is_found_by_email()
    {
        db.SkipIfUnavailable();
        var user = TestData.NewUser();
        await TestData.Save(db, ctx => new UserRepository(ctx).Save(user));

        await using var ctx = db.NewDomainContext();
        var loaded = await new UserRepository(ctx).ByEmail(Email.Create(user.Email.Value));

        Assert.True(loaded.HasValue);
        Assert.Equal(user.Id, loaded.Value.Id);
        Assert.Equal(user.Username, loaded.Value.Username);
        Assert.Equal(user.BirthDate, loaded.Value.BirthDate);
    }

    [SkippableFact]
    public async Task User_preferences_round_trip_and_missing_settings_read_as_defaults()
    {
        db.SkipIfUnavailable();
        var user = TestData.NewUser();
        user.UpdatePreferences(new PreferenceChanges
        {
            NutritionModule = false,
            WeeklyRecapEmail = true,
            SessionRpePrompt = PromptFrequency.TemplateSessionsOnly,
            MutedInsightTopics = [InsightTopic.Weather],
            FoodCountries = ["en:spain", "en:belgium"],
        });
        await TestData.Save(db, ctx => new UserRepository(ctx).Save(user));

        await using (var ctx = db.NewDomainContext())
        {
            var loaded = await new UserRepository(ctx).ById(user.Id);
            Assert.Equal(PreferencesJsonSnapshot(user.Preferences), PreferencesJsonSnapshot(loaded.Value.Preferences));
        }

        // A row written before a setting existed: the missing setting gets its default.
        await using (var ctx = db.NewDomainContext())
        {
            const string oldRow = """{"NutritionModule":false,"FoodCountry":"en:france"}""";
            await ctx.Database.ExecuteSqlAsync($"""UPDATE "Users" SET "Preferences" = {oldRow}::jsonb WHERE "Id" = {user.Id.Value}""");
            var loaded = await new UserRepository(ctx).ById(user.Id);
            Assert.False(loaded.Value.Preferences.NutritionModule);
            Assert.True(loaded.Value.Preferences.CardioModule);
            Assert.Equal(PromptFrequency.Always, loaded.Value.Preferences.SessionRpePrompt);
            // One country, from before several could be picked.
            Assert.Equal(["en:france"], loaded.Value.Preferences.FoodCountries);
        }
    }

    [SkippableFact]
    public async Task Year_in_review_deliveries_are_remembered_once_per_user_and_year_and_opted_in_users_are_found()
    {
        db.SkipIfUnavailable();
        var optedIn = TestData.NewUser();
        optedIn.UpdatePreferences(new PreferenceChanges { YearInReviewEmail = true });
        var other = TestData.NewUser();
        await TestData.Save(db, async ctx =>
        {
            await new UserRepository(ctx).Save(optedIn);
            await new UserRepository(ctx).Save(other);
        });

        await using (var ctx = db.NewDomainContext())
        {
            var found = (await new UserRepository(ctx).OptedInToYearInReviewEmail()).Select(u => u.Id).ToList();
            Assert.Contains(optedIn.Id, found);
            Assert.DoesNotContain(other.Id, found);
        }

        await TestData.Save(db, ctx => new YearInReviewDeliveryRepository(ctx).Save(YearInReviewDelivery.Create(optedIn.Id, 2026, DateTime.UtcNow)));

        await using (var ctx = db.NewDomainContext())
        {
            var repo = new YearInReviewDeliveryRepository(ctx);
            Assert.Contains(optedIn.Id, await repo.SentTo(2026));
            Assert.DoesNotContain(optedIn.Id, await repo.SentTo(2025));
            Assert.DoesNotContain(other.Id, await repo.SentTo(2026));
        }

        // The unique index is the last line of defence against a second mark for the same user and year.
        await Assert.ThrowsAsync<DbUpdateException>(() =>
            TestData.Save(db, ctx => new YearInReviewDeliveryRepository(ctx).Save(YearInReviewDelivery.Create(optedIn.Id, 2026, DateTime.UtcNow))));
    }

    private static string PreferencesJsonSnapshot(UserPreferences p) =>
        System.Text.Json.JsonSerializer.Serialize(p with { MutedInsightTopics = p.MutedInsightTopics.Order().ToHashSet() });
}

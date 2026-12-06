using Bloom.Application.AccessTokens;
using Bloom.Infrastructure.Auth;
using Bloom.Infrastructure.WebApi.Controllers.AccessTokens;
using Bloom.Infrastructure.WebApi.Controllers.Body;
using Bloom.Infrastructure.WebApi.Controllers.Emailing;
using Bloom.Infrastructure.WebApi.Controllers.Exercises;
using Bloom.Infrastructure.WebApi.Controllers.GoogleHealth;
using Bloom.Infrastructure.WebApi.Controllers.Health;
using Bloom.Infrastructure.WebApi.Controllers.Ingest;
using Bloom.Infrastructure.WebApi.Controllers.Leaderboard;
using Bloom.Infrastructure.WebApi.Controllers.LoggedWorkouts;
using Bloom.Infrastructure.WebApi.Controllers.Nutrition;
using Bloom.Infrastructure.WebApi.Controllers.Reviews;
using Bloom.Infrastructure.WebApi.Controllers.Routes;
using Bloom.Infrastructure.WebApi.Controllers.Strava;
using Bloom.Infrastructure.WebApi.Controllers.Users;
using Bloom.Infrastructure.WebApi.Controllers.Webhooks;
using Bloom.Infrastructure.WebApi.Controllers.WorkoutTemplates;
using Bloom.Infrastructure.Webhooks;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi;

public static class Routes
{
    public static IEndpointRouteBuilder MapRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder webApi = app.MapGroup("/api");

        webApi.MapUserRoutes();
        webApi.MapAccessTokenRoutes();
        webApi.MapExerciseRoutes();
        webApi.MapTemplateRoutes();
        webApi.MapLogRoutes();
        webApi.MapEmailRoutes();
        webApi.MapStravaRoutes();
        webApi.MapGoogleHealthRoutes();
        webApi.MapLeaderboardRoutes();
        webApi.MapReviewRoutes();
        webApi.MapBodyRoutes();
        webApi.MapFoodRoutes();
        webApi.MapIngestRoutes();
        webApi.MapHealthRoutes();
        webApi.MapRouteRoutes();

        app.MapWebhookRoutes();

        return app;
    }

    /// <summary>
    /// Third-party callbacks. This is the only part of the app meant to be reachable from the internet, so it lives
    /// beside /api rather than under it: the ingress (Tailscale Funnel or nginx) exposes /webhooks/* and nothing else.
    /// Anonymous by design (providers can't log in), therefore rate limited, and kept out of the OpenAPI document
    /// because the frontend never calls it.
    /// </summary>
    private static RouteGroupBuilder MapWebhookRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder webhooks = app.MapGroup(WebhookOptions.PathPrefix)
            .AllowAnonymous()
            .RequireRateLimiting(WebhookRateLimit.PolicyName)
            .ExcludeFromDescription();

        webhooks.MapGet("/health", WebhookHealthController.Invoke)
            .WithName(nameof(WebhookHealthController));

        webhooks.MapGet("/strava", StravaWebhookValidationController.Invoke)
            .WithName(nameof(StravaWebhookValidationController));

        webhooks.MapPost("/strava", StravaWebhookEventController.Invoke)
            .WithName(nameof(StravaWebhookEventController));

        webhooks.MapPost("/google-health", GoogleHealthWebhookController.Invoke)
            .WithName(nameof(GoogleHealthWebhookController));

        return webhooks;
    }

    private static RouteGroupBuilder MapUserRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder userGroup = app.MapGroup("/users")
            .WithTags("Users");

        userGroup.MapPost("/register", RegisterUserController.Invoke)
            .WithName(nameof(RegisterUserController))
            .WithDescription("Register a new user.")
            .AllowAnonymous()
            .RequireRateLimiting("auth");

        userGroup.MapPost("/login", LoginUserController.Invoke)
            .WithName(nameof(LoginUserController))
            .WithDescription("Authenticate a user with email and password.")
            .AllowAnonymous()
            .RequireRateLimiting("auth");

        userGroup.MapPost("/logout", LogoutUserController.Invoke)
            .WithName(nameof(LogoutUserController))
            .WithDescription("Clear the auth cookie and end the session.")
            .RequireAuthorization();

        userGroup.MapGet("/me", GetCurrentUserController.Invoke)
            .WithName(nameof(GetCurrentUserController))
            .WithDescription("Get the currently authenticated user's profile.")
            .RequireAuthorization();

        userGroup.MapPut("/me", UpdateUserInfoController.Invoke)
            .WithName(nameof(UpdateUserInfoController))
            .WithDescription("Update the authenticated user's profile (full overwrite).")
            .RequireAuthorization();

        userGroup.MapDelete("/me", DeleteUserController.Invoke)
            .WithName(nameof(DeleteUserController))
            .WithDescription("Delete the authenticated user. Cascades to their templates and logs.")
            .RequireAuthorization()
            .SessionOnly();

        userGroup.MapPost("/me/change-password", ChangeUserPasswordController.Invoke)
            .WithName(nameof(ChangeUserPasswordController))
            .WithDescription("Change the authenticated user's password. Requires the current password.")
            .RequireAuthorization()
            .SessionOnly();

        userGroup.MapPut("/me/technical-points", UpdateTechnicalPointsController.Invoke)
            .WithName(nameof(UpdateTechnicalPointsController))
            .WithDescription("Update the authenticated user's technical points notes.")
            .RequireAuthorization();

        userGroup.MapPut("/me/gear", UpdateUserGearController.Invoke)
            .WithName(nameof(UpdateUserGearController))
            .WithDescription("Update the authenticated user's gear list (full overwrite).")
            .RequireAuthorization();

        userGroup.MapPut("/me/gear/icon", UpdateGearIconController.Invoke)
            .WithName(nameof(UpdateGearIconController))
            .WithDescription("Pick the icon for one gear item, or clear it to use the one guessed from its name.")
            .RequireAuthorization();

        userGroup.MapPost("/me/gear/rename", RenameUserGearController.Invoke)
            .WithName(nameof(RenameUserGearController))
            .WithDescription("Rename one gear item in the gear list and on every logged workout and template that uses it.")
            .RequireAuthorization();

        userGroup.MapPut("/me/sex", UpdateUserSexController.Invoke)
            .WithName(nameof(UpdateUserSexController))
            .WithDescription("Set or clear the authenticated user's sex (Male/Female), used for resting-energy estimates.")
            .RequireAuthorization();

        userGroup.MapGet("/me/heart-rate-zones", GetHeartRateZonesController.Invoke)
            .WithName(nameof(GetHeartRateZonesController))
            .WithDescription("The authenticated user's five heart-rate zones (null until set), plus what their data suggests for max and resting heart rate.")
            .RequireAuthorization();

        userGroup.MapPut("/me/heart-rate-zones", UpdateHeartRateZonesController.Invoke)
            .WithName(nameof(UpdateHeartRateZonesController))
            .WithDescription("Set the heart-rate zones from a method (max HR, heart-rate reserve or LTHR) and its figures; bounds are calculated unless given. Time in zone is recounted for every activity in the background.")
            .RequireAuthorization();

        userGroup.MapDelete("/me/heart-rate-zones", ClearHeartRateZonesController.Invoke)
            .WithName(nameof(ClearHeartRateZonesController))
            .WithDescription("Remove the heart-rate zones; the time in zone stored on activities is dropped in the background.")
            .RequireAuthorization();

        userGroup.MapGet("/me/preferences", GetUserPreferencesController.Invoke)
            .WithName(nameof(GetUserPreferencesController))
            .WithDescription("Every setting of the authenticated user: modules, feedback, prompts, logging aids, notifications and privacy.")
            .RequireAuthorization();

        userGroup.MapPatch("/me/preferences", UpdateUserPreferencesController.Invoke)
            .WithName(nameof(UpdateUserPreferencesController))
            .WithDescription("Change some settings; the ones left out stay as they are. Unknown settings are rejected. Turning something off never deletes data.")
            .RequireAuthorization();

        userGroup.MapPut("/me/leaderboard-visibility", UpdateLeaderboardVisibilityController.Invoke)
            .WithName(nameof(UpdateLeaderboardVisibilityController))
            .WithDescription("Choose whether the authenticated user appears on the monthly leaderboard for other users.")
            .RequireAuthorization();

        return userGroup;
    }

    /// <summary>Managed from a signed-in browser only: a personal access token can't list, make or revoke tokens.</summary>
    private static RouteGroupBuilder MapAccessTokenRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder tokenGroup = app.MapGroup("/users/me/access-tokens")
            .WithTags("Access tokens")
            .RequireAuthorization()
            .SessionOnly();

        tokenGroup.MapGet("", ListAccessTokensController.Invoke)
            .WithName(nameof(ListAccessTokensController))
            .WithDescription("Your personal access tokens, newest first: name, scopes, created, expiry and last-used date. Never the secret.");

        tokenGroup.MapPost("", CreateAccessTokenController.Invoke)
            .WithName(nameof(CreateAccessTokenController))
            .WithDescription("Make a personal access token for scripts, phone automations and AI tools. Scopes: ingest:write, read, write. The secret is in this response only.");

        tokenGroup.MapDelete("/{TokenId:guid}", RevokeAccessTokenController.Invoke)
            .WithName(nameof(RevokeAccessTokenController))
            .WithDescription("Revoke a personal access token; requests with it get 401 from then on.");

        return tokenGroup;
    }

    private static RouteGroupBuilder MapExerciseRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder exerciseGroup = app.MapGroup("/exercises")
            .WithTags("Exercises")
            .RequireAuthorization();

        exerciseGroup.MapGet("/{ExerciseId:guid}", FindExerciseByIdController.Invoke)
            .WithName(nameof(FindExerciseByIdController))
            .WithDescription("Find an exercise by its unique identifier.");

        exerciseGroup.MapGet("", SearchExerciseCatalogController.Invoke)
            .WithName(nameof(SearchExerciseCatalogController))
            .WithDescription("Search for exercises based on specified criteria.");

        exerciseGroup.MapPost("", CreateCustomExerciseController.Invoke)
            .WithName(nameof(CreateCustomExerciseController))
            .WithDescription("Create a custom exercise owned by the authenticated user.");

        exerciseGroup.MapPut("/{ExerciseId:guid}", UpdateCustomExerciseController.Invoke)
            .WithName(nameof(UpdateCustomExerciseController))
            .WithDescription("Update a custom exercise owned by the authenticated user (full overwrite).");

        exerciseGroup.MapDelete("/{ExerciseId:guid}", DeleteCustomExerciseController.Invoke)
            .WithName(nameof(DeleteCustomExerciseController))
            .WithDescription("Delete a custom exercise owned by the authenticated user.");

        return exerciseGroup;
    }


    private static RouteGroupBuilder MapTemplateRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder templateGroup = app.MapGroup("/templates")
            .WithTags("Templates")
            .RequireAuthorization();

        templateGroup.MapGet("", GetUserWorkoutTemplatesController.Invoke)
            .WithName(nameof(GetUserWorkoutTemplatesController))
            .WithDescription("Get workout templates for the authenticated user with optional name search.");

        templateGroup.MapGet("/{TemplateId:guid}", FindWorkoutTemplateByIdController.Invoke)
            .WithName(nameof(FindWorkoutTemplateByIdController))
            .WithDescription("Find a workout template by its unique identifier.");

        templateGroup.MapPost("", CreateWorkoutTemplateController.Invoke)
            .WithName(nameof(CreateWorkoutTemplateController))
            .WithDescription("Create a new workout template.");

        templateGroup.MapPut("/{TemplateId:guid}", UpdateWorkoutTemplateController.Invoke)
            .WithName(nameof(UpdateWorkoutTemplateController))
            .WithDescription("Update an existing workout template by id (full overwrite).");

        templateGroup.MapDelete("/{TemplateId:guid}", DeleteWorkoutTemplateController.Invoke)
            .WithName(nameof(DeleteWorkoutTemplateController))
            .WithDescription("Delete a workout template by id.");

        return templateGroup;
    }

    private static RouteGroupBuilder MapLogRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder logGroup = app.MapGroup("/logs")
            .WithTags("Logs")
            .RequireAuthorization();

        logGroup.MapGet("", GetUserLoggedWorkoutsController.Invoke)
            .WithName(nameof(GetUserLoggedWorkoutsController))
            .WithDescription("Get workout logs for the authenticated user. Optionally filter by name, date range (from/to), and gear used.");

        logGroup.MapGet("/{LoggedWorkoutId:guid}", FindLoggedWorkoutByIdController.Invoke)
            .WithName(nameof(FindLoggedWorkoutByIdController))
            .WithDescription("Find a workout log by its unique identifier.");

        logGroup.MapPost("", CreateLoggedWorkoutController.Invoke)
            .WithName(nameof(CreateLoggedWorkoutController))
            .WithDescription("Create a new workout log.");

        logGroup.MapGet("/imports", ListImportBatchesController.Invoke)
            .WithName(nameof(ListImportBatchesController))
            .WithDescription("Your import history, newest first.");

        logGroup.MapPost("/imports/{ImportBatchId:guid}/undo", UndoImportBatchController.Invoke)
            .WithName(nameof(UndoImportBatchController))
            .WithDescription("Undo an import: removes its workouts and templates, and the exercises it created unless they're used elsewhere.");

        logGroup.MapPost("/import", ImportLoggedWorkoutsController.Invoke)
            .WithName(nameof(ImportLoggedWorkoutsController))
            .WithDescription("Import many workout logs at once (e.g. from a Bloom export). Workouts you already have are skipped; invalid ones are reported per workout.");

        logGroup.MapPut("/{LoggedWorkoutId:guid}", UpdateLoggedWorkoutController.Invoke)
            .WithName(nameof(UpdateLoggedWorkoutController))
            .WithDescription("Update an existing workout log by id (full overwrite).");

        logGroup.MapPut("/{LoggedWorkoutId:guid}/session-rpe", RateLoggedWorkoutSessionController.Invoke)
            .WithName(nameof(RateLoggedWorkoutSessionController))
            .WithDescription("Rate how hard a whole session felt (Foster CR-10, 0-10). A null sessionRpe clears the rating.");

        logGroup.MapDelete("/{LoggedWorkoutId:guid}", DeleteLoggedWorkoutController.Invoke)
            .WithName(nameof(DeleteLoggedWorkoutController))
            .WithDescription("Delete a workout log by id.");

        logGroup.MapGet("/pr", GetLoggedExercisePrsController.Invoke)
            .WithName(nameof(GetLoggedExercisePrsController))
            .WithDescription("Get personal records (max weight per exercise) for all logged exercises. Optionally filter by name, type, or target muscle group.");

        logGroup.MapGet("/volume", GetLoggedExerciseVolumeController.Invoke)
            .WithName(nameof(GetLoggedExerciseVolumeController))
            .WithDescription("Get monthly max weight per exercise for all logged exercises. Optionally filter by name, type, target muscle group, and date range.");

        return logGroup;
    }

    private static RouteGroupBuilder MapFoodRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder food = app.MapGroup("/food")
            .WithTags("Food")
            .RequireAuthorization();

        food.MapGet("/foods", ListFoodsController.Invoke)
            .WithName(nameof(ListFoodsController))
            .WithDescription("The authenticated user's foods, by name. Optional search on name and brand.");

        food.MapPost("/foods", CreateFoodController.Invoke)
            .WithName(nameof(CreateFoodController))
            .WithDescription("Add a food (nutrients per 100 g, optional serving sizes) to the user's list.");

        food.MapPost("/foods/from-database", SaveDatabaseFoodController.Invoke)
            .WithName(nameof(SaveDatabaseFoodController))
            .WithDescription("Save a product from the food database (by barcode) to the user's foods. A product saved before returns that copy.");

        food.MapGet("/search", SearchFoodsController.Invoke)
            .WithName(nameof(SearchFoodsController))
            .WithDescription("Search the user's foods and Open Food Facts by name, brand or barcode. Own foods come first; when the database can't be reached, onlineUnavailable is true and own foods still come back.");

        food.MapPut("/foods/{FoodId:guid}", UpdateFoodController.Invoke)
            .WithName(nameof(UpdateFoodController))
            .WithDescription("Change a food. Entries already logged keep the values they were logged with.");

        food.MapDelete("/foods/{FoodId:guid}", DeleteFoodController.Invoke)
            .WithName(nameof(DeleteFoodController))
            .WithDescription("Remove a food from the list. Entries logged from it stay.");

        food.MapGet("/days/{Date}", GetFoodDayController.Invoke)
            .WithName(nameof(GetFoodDayController))
            .WithDescription("What the user logged on a day (yyyy-MM-dd), with totals. A day without entries comes back empty.");

        food.MapPost("/days/{Date}/entries", LogFoodEntryController.Invoke)
            .WithName(nameof(LogFoodEntryController))
            .WithDescription("Log a food and amount, or a quick add, on a day. A repeated clientId returns the entry already logged.");

        food.MapPut("/days/{Date}/entries/{EntryId:guid}", UpdateFoodEntryController.Invoke)
            .WithName(nameof(UpdateFoodEntryController))
            .WithDescription("Change a logged entry's amount, or a quick add's totals.");

        food.MapDelete("/days/{Date}/entries/{EntryId:guid}", DeleteFoodEntryController.Invoke)
            .WithName(nameof(DeleteFoodEntryController))
            .WithDescription("Remove an entry from a day; returns the day.");

        food.MapPut("/days/{Date}/status", SetFoodDayStatusController.Invoke)
            .WithName(nameof(SetFoodDayStatusController))
            .WithDescription("Mark a day Complete or Incomplete (not everything was logged).");

        food.MapGet("/recent", GetRecentFoodsController.Invoke)
            .WithName(nameof(GetRecentFoodsController))
            .WithDescription("Foods logged in the 30 days up to today, most often logged first, each with the amount logged last time.");

        food.MapGet("/expenditure", GetExpenditureController.Invoke)
            .WithName(nameof(GetExpenditureController))
            .WithDescription("Estimated daily expenditure from your intake and weight trend, how sure it is, and weekly intake, expenditure and weight trend. Null when switched off.");

        food.MapPost("/days/{Date}/copy", CopyFoodEntriesController.Invoke)
            .WithName(nameof(CopyFoodEntriesController))
            .WithDescription("Copy entries (or a whole day) from fromDate to this day, as new entries with the foods' current values. A repeated clientId copies nothing twice.");

        food.MapPost("/days/{Date}/saved-meal", LogSavedMealController.Invoke)
            .WithName(nameof(LogSavedMealController))
            .WithDescription("Log every food of a saved meal on this day, each as its own entry. A repeated clientId logs nothing twice.");

        food.MapGet("/saved-meals", ListSavedMealsController.Invoke)
            .WithName(nameof(ListSavedMealsController))
            .WithDescription("The user's saved meals, by name.");

        food.MapPost("/saved-meals", CreateSavedMealController.Invoke)
            .WithName(nameof(CreateSavedMealController))
            .WithDescription("Save entries logged on a day (or the whole day) as a named meal.");

        food.MapDelete("/saved-meals/{SavedMealId:guid}", DeleteSavedMealController.Invoke)
            .WithName(nameof(DeleteSavedMealController))
            .WithDescription("Remove a saved meal. Entries logged from it stay.");

        food.MapPost("/recipes", CreateRecipeController.Invoke)
            .WithName(nameof(CreateRecipeController))
            .WithDescription("Add a recipe: a food made of the user's foods, with a cooked weight or a number of servings. Its values per 100 g are worked out from the ingredients.");

        food.MapPut("/recipes/{FoodId:guid}", UpdateRecipeController.Invoke)
            .WithName(nameof(UpdateRecipeController))
            .WithDescription("Change a recipe's ingredients, cooked weight or servings. Entries already logged keep their values.");

        food.MapGet("/targets", GetNutritionTargetsController.Invoke)
            .WithName(nameof(GetNutritionTargetsController))
            .WithDescription("The user's daily calorie and macro targets; null until set.");

        food.MapPut("/targets", SetNutritionTargetsController.Invoke)
            .WithName(nameof(SetNutritionTargetsController))
            .WithDescription("Set the user's daily calorie and macro targets.");

        return food;
    }

    private static RouteGroupBuilder MapBodyRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder bodyGroup = app.MapGroup("/body")
            .WithTags("Body")
            .RequireAuthorization();

        bodyGroup.MapGet("", ListBodyMeasurementsController.Invoke)
            .WithName(nameof(ListBodyMeasurementsController))
            .WithDescription("The authenticated user's body log (weight, body fat), oldest first. Optional from/to dates (inclusive).");

        bodyGroup.MapPut("/{Date}", LogBodyMeasurementController.Invoke)
            .WithName(nameof(LogBodyMeasurementController))
            .WithDescription("Log a weigh-in for a day (yyyy-MM-dd). Creates or updates that day; leaving out bodyFatPct keeps the day's existing reading.");

        bodyGroup.MapDelete("/{Date}", DeleteBodyMeasurementController.Invoke)
            .WithName(nameof(DeleteBodyMeasurementController))
            .WithDescription("Remove a day (yyyy-MM-dd) from the body log.");

        return bodyGroup;
    }

    private static RouteGroupBuilder MapHealthRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder healthGroup = app.MapGroup("/health")
            .WithTags("Health")
            .RequireAuthorization();

        healthGroup.MapGet("", GetHealthDataController.Invoke)
            .WithName(nameof(GetHealthDataController))
            .WithDescription("Steps, sleep and heart metrics between from and to (inclusive, yyyy-MM-dd), one source per day: when several report the same day the preferred one is returned.");

        return healthGroup;
    }

    private static RouteGroupBuilder MapRouteRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder routeGroup = app.MapGroup("/routes")
            .WithTags("Routes")
            .RequireAuthorization();

        routeGroup.MapGet("/polylines", GetRoutePolylinesController.Invoke)
            .WithName(nameof(GetRoutePolylinesController))
            .WithDescription("Simplified tracks (encoded polylines) of your GPS activities between from and to (inclusive, yyyy-MM-dd), optionally for one sport, for heatmaps.");

        routeGroup.MapGet("/best-efforts", GetBestEffortsController.Invoke)
            .WithName(nameof(GetBestEffortsController))
            .WithDescription("The user's personal records over all activities: fastest 400 m, 1 k, 5 k, 10 k, half and full marathon, best 5/20/60-minute power or speed, with how each record progressed.");

        routeGroup.MapGet("/{WorkoutId:guid}/best-efforts", GetRouteBestEffortsController.Invoke)
            .WithName(nameof(GetRouteBestEffortsController))
            .WithDescription("The fastest stretches inside one activity (where they start, how long they took), flagged as PR where they beat every earlier effort. The route id is the workout id.");

        routeGroup.MapGet("/{WorkoutId:guid}/streams", GetRouteStreamsController.Invoke)
            .WithName(nameof(GetRouteStreamsController))
            .WithDescription("Stats and resampled streams (distance, time, position, elevation, heart rate, cadence, power, speed) of a workout's route. The route id is the workout id.");

        return routeGroup;
    }

    /// <summary>
    /// Batches of health data pushed by scripts, shortcuts and bridge apps (docs: /docs/ingest). A token needs the
    /// ingest:write scope (read/write tokens can't push here, ingest tokens can't do anything else); a browser session can too.
    /// </summary>
    private static RouteGroupBuilder MapIngestRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder ingestGroup = app.MapGroup("/ingest")
            .WithTags("Ingest")
            .RequireAuthorization()
            .RequireScope(AccessTokenScopeNames.IngestWrite);

        ingestGroup.MapPost("/daily-activity", IngestDailyActivityController.Invoke)
            .WithName(nameof(IngestDailyActivityController))
            .WithDescription("Store up to 1000 days of activity totals (steps, active kcal, distance, floors, active minutes). Idempotent on (source, externalId); invalid records are reported by index and the rest is stored.");

        ingestGroup.MapPost("/sleep", IngestSleepSessionsController.Invoke)
            .WithName(nameof(IngestSleepSessionsController))
            .WithDescription("Store up to 1000 sleep sessions (start/end with UTC offset, stages, efficiency, score). Idempotent on (source, externalId); invalid records are reported by index and the rest is stored.");

        ingestGroup.MapPost("/heart", IngestHeartMetricsController.Invoke)
            .WithName(nameof(IngestHeartMetricsController))
            .WithDescription("Store up to 1000 days of heart metrics (resting HR, HRV RMSSD, SpO2, respiratory rate, skin temperature delta). Idempotent on (source, externalId); invalid records are reported by index and the rest is stored.");

        ingestGroup.MapPost("/body", IngestBodyMeasurementsController.Invoke)
            .WithName(nameof(IngestBodyMeasurementsController))
            .WithDescription("Add up to 1000 weigh-ins to the body log, one per day. Days logged by hand in Bloom win and are skipped; invalid records are reported by index and the rest is stored.");

        return ingestGroup;
    }

    private static RouteGroupBuilder MapReviewRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder reviewGroup = app.MapGroup("/review")
            .WithTags("Review")
            .RequireAuthorization();

        reviewGroup.MapGet("/period", GetPeriodSummaryController.Invoke)
            .WithName(nameof(GetPeriodSummaryController))
            .WithDescription("Review of any period between from and to (inclusive, yyyy-MM-dd, UTC, at most 366 days): sessions, volume, sets per muscle group, cardio, PRs, goal progress and health averages, compared with the previous period of equal length and the average of the four before it.");

        reviewGroup.MapGet("/year/{year:int}", GetYearInReviewController.Invoke)
            .WithName(nameof(GetYearInReviewController))
            .WithDescription("Year in review for a calendar year (UTC days): totals, PRs, top exercises, longest streak, best month, goal weeks and per-day activity for the heatmap.");

        return reviewGroup;
    }

    private static RouteGroupBuilder MapLeaderboardRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder leaderboardGroup = app.MapGroup("/leaderboard")
            .WithTags("Leaderboard")
            .RequireAuthorization();

        leaderboardGroup.MapGet("", GetMonthlyLeaderboardController.Invoke)
            .WithName(nameof(GetMonthlyLeaderboardController))
            .WithDescription("Monthly leaderboard across all users: training volume, new PRs and active days. Defaults to the current month (UTC).");

        return leaderboardGroup;
    }

    private static RouteGroupBuilder MapGoogleHealthRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/google-health")
            .WithTags("Google Health")
            .RequireAuthorization();

        group.MapGet("/status", GetGoogleHealthStatusController.Invoke)
            .WithName(nameof(GetGoogleHealthStatusController))
            .WithDescription("Whether Google Health can be connected on this instance, is connected, when it last synced and whether new data arrives by webhook.");

        group.MapGet("/auth-url", GetGoogleHealthAuthUrlController.Invoke)
            .WithName(nameof(GetGoogleHealthAuthUrlController))
            .WithDescription("The Google consent URL for reading steps, sleep and heart metrics.")
            .SessionOnly();

        group.MapGet("/callback", GoogleHealthCallbackController.Invoke)
            .WithName(nameof(GoogleHealthCallbackController))
            .WithDescription("Google's OAuth redirect: stores the connection, imports the last 90 days and redirects to the profile.")
            .SessionOnly();

        group.MapPost("/sync", SyncGoogleHealthController.Invoke)
            .WithName(nameof(SyncGoogleHealthController))
            .WithDescription("Import what is new in Google Health since the last sync.");

        group.MapDelete("/disconnect", DisconnectGoogleHealthController.Invoke)
            .WithName(nameof(DisconnectGoogleHealthController))
            .WithDescription("Remove the webhook subscription and stored tokens. Imported data stays unless deleteData=true.")
            .SessionOnly();

        return group;
    }

    private static RouteGroupBuilder MapEmailRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder group = app.MapGroup("/email")
            .WithTags("Email");

        group.MapPost("/test", SendTestEmailController.Invoke)
            .WithName(nameof(SendTestEmailController))
            .WithDescription("Send a test email to the signed-in user's address. 409 when this instance has no SMTP server configured.")
            .RequireAuthorization()
            .SessionOnly();

        return group;
    }

    private static RouteGroupBuilder MapStravaRoutes(this IEndpointRouteBuilder app)
    {
        RouteGroupBuilder stravaGroup = app.MapGroup("/strava")
            .WithTags("Strava");

        stravaGroup.MapGet("/status", GetStravaStatusController.Invoke)
            .WithName(nameof(GetStravaStatusController))
            .WithDescription("Get the current user's Strava connection status.")
            .RequireAuthorization();

        stravaGroup.MapGet("/auth-url", GetStravaAuthUrlController.Invoke)
            .WithName(nameof(GetStravaAuthUrlController))
            .WithDescription("Get the Strava OAuth authorization URL.")
            .RequireAuthorization();

        stravaGroup.MapGet("/callback", StravaCallbackController.Invoke)
            .WithName(nameof(StravaCallbackController))
            .WithDescription("Handle the Strava OAuth callback and store tokens.")
            .RequireAuthorization();

        stravaGroup.MapDelete("/disconnect", DisconnectStravaController.Invoke)
            .WithName(nameof(DisconnectStravaController))
            .WithDescription("Disconnect Strava from the current user's account.")
            .RequireAuthorization();

        stravaGroup.MapPost("/import", ImportStravaHistoryController.Invoke)
            .WithName(nameof(ImportStravaHistoryController))
            .WithDescription("Import all historical Strava activities as workout logs.")
            .RequireAuthorization();

        stravaGroup.MapPost("/sync", SyncStravaController.Invoke)
            .WithName(nameof(SyncStravaController))
            .WithDescription("Sync new Strava activities since the last sync.")
            .RequireAuthorization();

        return stravaGroup;
    }
}

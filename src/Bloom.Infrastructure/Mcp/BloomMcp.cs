using Bloom.Application.AccessTokens;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Infrastructure.Auth;
using Bloom.Infrastructure.ExceptionHandlers;
using Bloom.Shared.Exceptions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using ModelContextProtocol;
using ModelContextProtocol.AspNetCore;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>The MCP server: a way for someone's own AI assistant to use Bloom, with their access token.</summary>
public static class BloomMcp
{
    /// <summary>The tools of a module that can be switched off: off = not listed, and calling one anyway says why.</summary>
    private static readonly Dictionary<string, (string Off, Func<UserPreferences, bool> IsOn)> Gated = new()
    {
        ["get_leaderboard"] = ("The leaderboard is turned off in Bloom's settings.", p => p.LeaderboardModule),
        ["get_food_day"] = Nutrition,
        ["search_my_foods"] = Nutrition,
        ["log_food"] = Nutrition,
        ["what_if"] = Nutrition,
        ["create_goal"] = ("Goals are turned off in Bloom's settings.", p => p.GoalsModule),
        ["extend_goal"] = ("Goals are turned off in Bloom's settings.", p => p.GoalsModule),
        ["archive_goal"] = ("Goals are turned off in Bloom's settings.", p => p.GoalsModule),
        ["save_program"] = ("Programs are turned off in Bloom's settings.", p => p.ProgramsModule),
        ["start_program"] = ("Programs are turned off in Bloom's settings.", p => p.ProgramsModule),
        ["move_program_workout"] = ("Programs are turned off in Bloom's settings.", p => p.ProgramsModule),
        ["check_in"] = ("Training science is turned off in Bloom's settings.", p => p.TrainingScienceModule),
        ["suggest_weight"] = ("Training science is turned off in Bloom's settings.", p => p.TrainingScienceModule),
        ["update_food_entry"] = Nutrition,
        ["update_food"] = Nutrition,
        ["delete_food"] = Nutrition,
        ["get_goals"] = ("Goals are turned off in Bloom's settings.", p => p.GoalsModule),
        ["mark_goal_seen"] = ("Goals are turned off in Bloom's settings.", p => p.GoalsModule),
        ["set_leaderboard_visibility"] = ("The leaderboard is turned off in Bloom's settings.", p => p.LeaderboardModule),
        ["delete_goal"] = ("Goals are turned off in Bloom's settings.", p => p.GoalsModule),
        ["get_training_load"] = ("Training science is turned off in Bloom's settings.", p => p.TrainingScienceModule),
        ["get_insights"] = ("Insights are turned off in Bloom's settings.", p => p.Insights),
        ["predict_lift"] = ("Predictions are turned off in Bloom's settings.", p => p.Predictions),
        ["predict_races"] = ("Predictions are turned off in Bloom's settings.", p => p.Predictions),
        ["list_programs"] = ("Programs are turned off in Bloom's settings.", p => p.ProgramsModule),
        ["delete_program"] = ("Programs are turned off in Bloom's settings.", p => p.ProgramsModule),
        ["log_water"] = Nutrition,
        ["describe_meal"] = ("Describe a meal is turned off in Bloom's settings (or Nutrition is).", p => p.NutritionModule && p.DescribeMeal),
        ["copy_food"] = Nutrition,
        ["complete_plate"] = Nutrition,
        ["suggest_meal"] = Nutrition,
        ["close_food_day"] = Nutrition,
        ["get_nutrients"] = Nutrition,
        ["get_food_days"] = Nutrition,
        ["export_food_log"] = Nutrition,
        ["get_recent_foods"] = Nutrition,
        ["list_nutrient_keys"] = Nutrition,
        ["get_sleep_timing"] = Health,
        ["get_critical_speed"] = ("Predictions are turned off in Bloom's settings (or Cardio & routes is).", p => p.Predictions && p.CardioModule),
        ["search_food_database"] = Nutrition,
        ["save_database_food"] = Nutrition,
        ["delete_food_entry"] = Nutrition,
        ["delete_saved_meal"] = Nutrition,
        ["save_recipe"] = Nutrition,
        ["save_meal"] = Nutrition,
        ["scale_meal"] = Nutrition,
        ["swap_ingredient"] = Nutrition,
        ["fit_meal"] = ("Meal ideas are turned off in Bloom's settings (or Nutrition is).", p => p.NutritionModule && p.MealIdeas),
        ["log_meal"] = Nutrition,
        ["get_check_in"] = CheckIn,
        ["run_check_in"] = CheckIn,
        ["answer_check_in"] = CheckIn,
        ["get_energy_balance"] = ("Energy balance is turned off in Bloom's settings (or Nutrition is).", p => p.NutritionModule && p.EnergyBalance),
        ["get_expenditure"] = ("The expenditure estimate is turned off in Bloom's settings (or Nutrition is).", p => p.NutritionModule && p.ExpenditureEstimate),
        ["set_nutrition_goal"] = Nutrition,
        ["set_nutrition_targets"] = Nutrition,
        ["set_nutrient_targets"] = Nutrition,
        ["get_up_next"] = ("Training science is turned off in Bloom's settings.", p => p.TrainingScienceModule),
        ["plan_week"] = ("Training science is turned off in Bloom's settings.", p => p.TrainingScienceModule),
        ["get_readiness"] = ("Training science is turned off in Bloom's settings.", p => p.TrainingScienceModule),
        ["get_health_metrics"] = ("Health data is turned off in Bloom's settings.", p => p.HealthDataModule),
        ["get_sleep_night"] = Health,
        ["get_heart_rate_day"] = Health,
        ["get_workout_heart_rate"] = Health,
        ["get_heart_rate_zones"] = Health,
        ["set_heart_rate_zones"] = Health,
        ["reset_heart_rate_zones"] = Health,
        ["confirm_set_heart_rate_peaks"] = ("Heart rate per set is turned off in Bloom's settings (or Health data is).", p => p.HealthDataModule && p.SetHeartRate),
        ["get_best_efforts"] = Cardio,
        ["get_activity_best_efforts"] = Cardio,
        ["get_splits"] = Cardio,
        ["get_series"] = InsightsOn,
        ["get_workout_insight"] = InsightsOn,
        ["list_insights"] = InsightsOn,
        ["rate_insight"] = InsightsOn,
        ["get_vo2_max"] = ("The VO2 max estimate is turned off in Bloom's settings (or Health data is).", p => p.HealthDataModule && p.Vo2MaxEstimate),
    };

    /// <summary>Widgets (<see cref="McpApps"/>) that show a gated tool follow its gate: not listed, and reading one says why.</summary>
    private static readonly Dictionary<string, string> GatedResources = new()
    {
        [McpApps.Readiness] = "get_readiness",
    };

    private static (string, Func<UserPreferences, bool>) InsightsOn =>
        ("Insights are turned off in Bloom's settings (or Training science is).", p => p.TrainingScienceModule && p.Insights);

    private static (string, Func<UserPreferences, bool>) Cardio => ("Cardio & routes is turned off in Bloom's settings.", p => p.CardioModule);

    private static (string, Func<UserPreferences, bool>) Health => ("Health data is turned off in Bloom's settings.", p => p.HealthDataModule);

    private static (string, Func<UserPreferences, bool>) CheckIn =>
        ("The weekly check-in is turned off in Bloom's settings (or Nutrition is).", p => p.NutritionModule && p.WeeklyCheckIn);

    private static (string, Func<UserPreferences, bool>) Nutrition => ("Nutrition is turned off in Bloom's settings.", p => p.NutritionModule);

    public static IServiceCollection AddBloomMcp(this IServiceCollection services)
    {
        services.AddScoped<Deletions>();
        services.AddMcpServer()
            .WithHttpTransport(o => o.SessionMode = HttpServerSessionMode.StatefulForInitializeClients)
            .WithTools<FoodTools>()
            .WithTools<WorkoutTools>()
            .WithTools<HealthTools>()
            .WithTools<WriteTools>()
            .WithTools<DeleteTools>()
            .WithTools<CoachTools>()
            .WithTools<ManageTools>()
            .WithTools<MealTools>()
            .WithTools<MacroTools>()
            .WithTools<HeartTools>()
            .WithTools<RouteTools>()
            .WithTools<InsightTools>()
            .WithTools<SetupTools>()
            .WithTools<InboxTools>()
            .WithTools<SourceTools>()
            .WithTools<TrendTools>()
            .WithTools<ProfileTools>()
            .WithResources<TodayResource>()
            .WithResources<McpApps>()
            .WithPrompts<CoachPrompts>()
            .WithRequestFilters(filters => filters
                .AddListPromptsFilter(next => async (request, ct) =>
                {
                    var result = await next(request, ct);
                    if (!(await Preferences(request.Services!, ct)).NutritionModule)
                        result.Prompts = result.Prompts.Where(p => p.Name != CoachPrompts.MealPrompt).ToList();
                    return result;
                })
                .AddGetPromptFilter(next => async (request, ct) =>
                {
                    if (request.Params?.Name == CoachPrompts.MealPrompt && !(await Preferences(request.Services!, ct)).NutritionModule)
                        throw new McpException("Nutrition is turned off in Bloom's settings.");
                    return await next(request, ct);
                })
                .AddListResourcesFilter(next => async (request, ct) =>
                {
                    var result = await next(request, ct);
                    var preferences = await Preferences(request.Services!, ct);
                    result.Resources = result.Resources
                        .Where(r => !GatedResources.TryGetValue(r.Uri, out var tool) || Gated[tool].IsOn(preferences)).ToList();
                    return result;
                })
                .AddReadResourceFilter(next => async (request, ct) =>
                {
                    if (request.Params?.Uri is { } uri && GatedResources.TryGetValue(uri, out var tool)
                        && Gated[tool] is var gate && !gate.IsOn(await Preferences(request.Services!, ct)))
                        throw new McpException(gate.Off);
                    return await McpClock.For(request.Services!, () => next(request, ct), ct);
                })
                .AddListToolsFilter(next => async (request, ct) =>
                {
                    var result = await next(request, ct);
                    var preferences = await Preferences(request.Services!, ct);
                    result.Tools = result.Tools.Where(t => !Gated.TryGetValue(t.Name, out var gate) || gate.IsOn(preferences)).ToList();
                    return result;
                })
                .AddCallToolFilter(next => async (request, ct) =>
                {
                    if (request.Params?.Name is { } name && Gated.TryGetValue(name, out var gate)
                        && !gate.IsOn(await Preferences(request.Services!, ct)))
                        throw new McpException(gate.Off);
                    // Whatever doesn't say it only reads needs the write scope, so a new tool can't forget to ask.
                    if ((request.MatchedPrimitive as McpServerTool)?.ProtocolTool.Annotations?.ReadOnlyHint != true
                        && request.User?.HasClaim(AuthSchemes.ScopeClaim, AccessTokenScopeNames.Write) != true)
                        throw new McpException("This access token can only read. Logging needs a token with the write scope.");
                    try
                    {
                        var result = await McpClock.For(request.Services!, () => next(request, ct), ct);
                        // A tool with a widget says so on its result too (MCP Apps); clients without them ignore _meta.
                        if ((request.MatchedPrimitive as McpServerTool)?.ProtocolTool.Meta?["ui"] is { } ui)
                        {
                            result.Meta ??= [];
                            result.Meta["ui"] = ui.DeepClone();
                        }
                        return result;
                    }
                    catch (Exception ex) when (BloomExceptionHandler.Classify(ex) is ({ } status and >= 400 and < 500, { } detail))
                    {
                        // Not found and not yours get the same answer, as in the app: whether someone else's item exists
                        // is not ours to tell. Everything else the app explains, the assistant hears in the same words.
                        // Answered as a failed result, not thrown: an McpException thrown after the tool ran reaches the
                        // assistant as the SDK's "An error occurred invoking …", without the reason.
                        var message = status != StatusCodes.Status404NotFound ? detail
                            : ex is LoggedWorkoutNotFoundException or LoggedWorkoutAccessDeniedException ? "No workout of yours has that id."
                            : "Nothing of yours has that id.";
                        return new CallToolResult { IsError = true, Content = [new TextContentBlock { Text = message }] };
                    }
                }));
        return services;
    }

    public static void MapBloomMcp(this IEndpointRouteBuilder api) =>
        api.MapMcp("/mcp")
            // A token only: a browser session cookie must not be usable here from another site.
            .RequireAuthorization(policy => policy
                .AddAuthenticationSchemes(AuthSchemes.PersonalAccessToken)
                .RequireAuthenticatedUser()
                .AddRequirements(new AccessTokenScopeRequirement()))
            // Every MCP call is a POST; reading needs read, and the call filter asks write of every tool that writes.
            .RequireScope(AccessTokenScopeNames.Read)
            .WithMetadata(new ExcludeFromDescriptionAttribute());

    private static async Task<UserPreferences> Preferences(IServiceProvider services, CancellationToken ct) =>
        (await services.GetRequiredService<IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput>>()
            .Execute(new GetUserPreferencesInput(), ct)).Preferences;
}

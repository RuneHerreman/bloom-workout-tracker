using Bloom.Infrastructure.Auth;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace Bloom.Infrastructure.WebApi.Controllers.Nutrition;

public static class NutritionEndpoints
{
    public static RouteGroupBuilder MapNutritionEndpoints(this IEndpointRouteBuilder app)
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

        food.MapGet("/days", GetFoodDaysController.Invoke)
            .WithName(nameof(GetFoodDaysController))
            .WithDescription("Totals against that day's targets for a run of days (from=yyyy-MM-dd, days=1-42), logged or not.");

        food.MapGet("/days/{Date}", GetFoodDayController.Invoke)
            .WithName(nameof(GetFoodDayController))
            .WithDescription("What the user logged on a day (yyyy-MM-dd), with totals. A day without entries comes back empty.");

        food.MapPost("/days/{Date}/entries", LogFoodEntryController.Invoke)
            .WithName(nameof(LogFoodEntryController))
            .WithDescription("Log a food and amount, or a quick add, on a day. A repeated clientId returns the entry already logged.");

        food.MapPost("/days/{Date}/entries/batch", LogFoodEntriesController.Invoke)
            .WithName(nameof(LogFoodEntriesController))
            .WithDescription("Log a whole plate on a day: every item or none. Items get client ids derived from clientId, so a replay logs nothing twice.");

        food.MapPut("/days/{Date}/entries/{EntryId:guid}", UpdateFoodEntryController.Invoke)
            .WithName(nameof(UpdateFoodEntryController))
            .WithDescription("Change a logged entry's amount, or a quick add's totals.");

        food.MapDelete("/days/{Date}/entries/{EntryId:guid}", DeleteFoodEntryController.Invoke)
            .WithName(nameof(DeleteFoodEntryController))
            .WithDescription("Remove an entry from a day; returns the day.");

        food.MapPut("/days/{Date}/status", SetFoodDayStatusController.Invoke)
            .WithName(nameof(SetFoodDayStatusController))
            .WithDescription("Mark a day Complete or Incomplete (not everything was logged).");

        food.MapGet("/days/{Date}/water", GetWaterDayController.Invoke)
            .WithName(nameof(GetWaterDayController))
            .WithDescription("Water drunk on a day and the daily goal. Null when Nutrition or Water tracking is off.");

        food.MapPost("/days/{Date}/water", LogWaterController.Invoke)
            .WithName(nameof(LogWaterController))
            .WithDescription("Log water drunk: adds millilitres to the day as a Water entry. 400 when Water tracking is off.");

        food.MapGet("/recent", GetRecentFoodsController.Invoke)
            .WithName(nameof(GetRecentFoodsController))
            .WithDescription("Foods logged in the 30 days up to today, most often logged first, each with the amount logged last time.");

        food.MapGet("/next-meal", GetNextMealController.Invoke)
            .WithName(nameof(GetNextMealController))
            .WithDescription("The meals probably left today and what each can hold of what is left, from your own eating times. Null when switched off or without targets.");

        food.MapGet("/next-meal/suggestions", SuggestNextMealController.Invoke)
            .WithName(nameof(SuggestNextMealController))
            .WithDescription("Up to 3 meals, mostly your own, scaled to what the next meal can hold. Empty when Food suggestions is off or nothing is left.");

        food.MapGet("/next-meal/complete", CompletePlateController.Invoke)
            .WithName(nameof(CompletePlateController))
            .WithDescription("Up to 3 of your foods, each at the amount that best closes the plate's gap to the next meal's budget.");

        food.MapGet("/usual-meals", GetUsualMealsController.Invoke)
            .WithName(nameof(GetUsualMealsController))
            .WithDescription("Sets of foods you keep eating together, those around the time asked for first. Empty when Food suggestions is off.");

        food.MapGet("/goes-with", GetFoodsGoingWithController.Invoke)
            .WithName(nameof(GetFoodsGoingWithController))
            .WithDescription("Up to 3 foods you usually eat along with the ones on the plate. Empty when Food suggestions is off.");

        food.MapGet("/expenditure", GetExpenditureController.Invoke)
            .WithName(nameof(GetExpenditureController))
            .WithDescription("Estimated daily expenditure from your intake and weight trend, how sure it is, and weekly intake, expenditure and weight trend. Null when switched off.");

        food.MapPost("/what-if", ProjectWeightController.Invoke)
            .WithName(nameof(ProjectWeightController))
            .WithDescription("Weight per week from a steady daily intake, with a range, the expenditure used and what changed training sessions burn. Writes nothing. Null when Nutrition is off.");

        food.MapGet("/energy-balance", GetEnergyBalanceController.Invoke)
            .WithName(nameof(GetEnergyBalanceController))
            .WithDescription("Burn, intake and balance per day with a verdict per week (date=any day of the last week, weeks=1-12). Null when switched off.");

        food.MapPost("/days/{Date}/copy", CopyFoodEntriesController.Invoke)
            .WithName(nameof(CopyFoodEntriesController))
            .WithDescription("Copy entries (or a whole day) from fromDate to this day, as new entries with the foods' current values. A repeated clientId copies nothing twice.");

        food.MapPost("/days/{Date}/saved-meal", LogSavedMealController.Invoke)
            .WithName(nameof(LogSavedMealController))
            .WithDescription("Log every food of a saved meal on this day, each as its own entry. A repeated clientId logs nothing twice.");

        food.MapGet("/nutrients/summary", GetNutrientSummaryController.Invoke)
            .WithName(nameof(GetNutrientSummaryController))
            .WithDescription("Every nutrient on an average logged day from..to (yyyy-MM-dd, at most 92 days), with the share of the calories that knows each one.");

        food.MapGet("/nutrient-targets", GetNutrientTargetsController.Invoke)
            .WithName(nameof(GetNutrientTargetsController))
            .WithDescription("Every nutrient's goal and limit on a day (date=yyyy-MM-dd): your own, else the reference value for your age, sex, weight and calorie target. Null when Nutrition or Nutrient targets is off.");

        food.MapPut("/nutrient-targets", SetNutrientTargetsController.Invoke)
            .WithName(nameof(SetNutrientTargetsController))
            .WithDescription("Your own nutrient goals and limits from a day on, in place of the reference values; an empty list resets to them. Needs calorie targets.");

        food.MapGet("/nutrients", ListNutrientsController.Invoke)
            .WithName(nameof(ListNutrientsController))
            .WithDescription("Every nutrient Bloom logs, in display order: key, name, unit, group and the parent it shows under.");

        food.MapGet("/saved-meals", ListSavedMealsController.Invoke)
            .WithName(nameof(ListSavedMealsController))
            .WithDescription("The user's saved meals, by name.");

        food.MapPost("/saved-meals", CreateSavedMealController.Invoke)
            .WithName(nameof(CreateSavedMealController))
            .WithDescription("Save entries logged on a day (or the whole day) as a named meal.");

        food.MapPut("/saved-meals/{SavedMealId:guid}", UpdateSavedMealController.Invoke)
            .WithName(nameof(UpdateSavedMealController))
            .WithDescription("Change a saved meal's name, picture, description and foods. Entries logged from it keep their values.");

        food.MapDelete("/saved-meals/{SavedMealId:guid}", DeleteSavedMealController.Invoke)
            .WithName(nameof(DeleteSavedMealController))
            .WithDescription("Remove a saved meal. Entries logged from it stay.");

        food.MapPost("/recipes", CreateRecipeController.Invoke)
            .WithName(nameof(CreateRecipeController))
            .WithDescription("Add a recipe: a food made of the user's foods, with a cooked weight or a number of servings. Its values per 100 g are worked out from the ingredients.");

        food.MapGet("/shopping-list", GetShoppingListController.Invoke)
            .WithName(nameof(GetShoppingListController))
            .WithDescription("Everything needed for the food planned after at, from a day on (days=1-31): the same food added up, recipes as their ingredients.");

        food.MapPut("/recipes/{FoodId:guid}", UpdateRecipeController.Invoke)
            .WithName(nameof(UpdateRecipeController))
            .WithDescription("Change a recipe's ingredients, cooked weight or servings. Entries already logged keep their values.");

        food.MapPost("/parse", ParseMealTextController.Invoke)
            .WithName(nameof(ParseMealTextController))
            .WithDescription("Match a typed description of a meal against saved meals, recent and own foods. Logs nothing. Empty when Describe a meal is off.");

        food.MapGet("/protein", GetWeeklyProteinController.Invoke)
            .WithName(nameof(GetWeeklyProteinController))
            .WithDescription("Protein a day per kg of body weight over the complete days of the week before today. Null without data or with Nutrition or Insights off.");

        food.MapGet("/targets", GetNutritionTargetsController.Invoke)
            .WithName(nameof(GetNutritionTargetsController))
            .WithDescription("The user's daily calorie and macro targets: the latest, or with date the ones that applied that day. Null until set.");

        food.MapPut("/targets", SetNutritionTargetsController.Invoke)
            .WithName(nameof(SetNutritionTargetsController))
            .WithDescription("Set the user's daily calorie and macro targets from a day on; earlier days keep theirs.");

        food.MapGet("/check-in", GetWeeklyCheckInController.Invoke)
            .WithName(nameof(GetWeeklyCheckInController))
            .WithDescription("The user's weight goal and the weekly check-in waiting for an answer. enabled is false (and the rest null) when the check-in is switched off.");

        food.MapPut("/goal", SetNutritionGoalController.Invoke)
            .WithName(nameof(SetNutritionGoalController))
            .WithDescription("Set the weight goal, rate, protein, carb/fat split and check-in weekday.");

        food.MapPost("/check-in", RunCheckInController.Invoke)
            .WithName(nameof(RunCheckInController))
            .WithDescription("Work out this week's check-in now. A pending one is worked out again; one already answered comes back as it is.");

        food.MapPost("/check-ins/{CheckInId:guid}/accept", AcceptCheckInController.Invoke)
            .WithName(nameof(AcceptCheckInController))
            .WithDescription("Take a check-in's suggestion, or edited values, as the targets from a day on. Earlier days keep their targets.");

        food.MapPost("/check-ins/{CheckInId:guid}/skip", SkipCheckInController.Invoke)
            .WithName(nameof(SkipCheckInController))
            .WithDescription("Leave the targets as they are this week.");

        food.MapPost("/import/macrofactor", ImportMacroFactorController.Invoke)
            .WithName(nameof(ImportMacroFactorController))
            .WithDescription("Import a MacroFactor export as one undoable import: food log, scale weights and expenditure estimates. A newer export updates the days an earlier one added; what you logged in Bloom is never touched. 409 while Nutrition is switched off.");

        food.MapGet("/export", ExportFoodLogController.Invoke)
            .WithName(nameof(ExportFoodLogController))
            .WithDescription("Every day from..to with food, targets or an estimate: its entries, totals, targets and expenditure, for the data export. 409 while Nutrition is switched off.");

        return food;
    }
}

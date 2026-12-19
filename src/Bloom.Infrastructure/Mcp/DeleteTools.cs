using System.ComponentModel;
using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Bloom.Application.Goals;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Nutrition;
using Bloom.Application.Programs;
using Bloom.Application.WorkoutTemplates;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>
/// MCP tools that delete (#288). Every one answers a first call with what would go and a code, and only deletes when the
/// code comes back as <c>confirm</c>. The write scope is asked by the call filter in <see cref="BloomMcp"/>.
/// </summary>
[McpServerToolType]
public sealed class DeleteTools
{
    [McpServerTool(Name = "delete_workout", Destructive = true), Description(
        "Delete a logged workout. Call it without confirm first: nothing is deleted, you get what would go and a confirm code. " +
        "Show that to the user and, only after they say yes, call again with the code.")]
    public static Task<McpDeletion> Workout(
        McpServer server,
        IUseCase<FindLoggedWorkoutByIdInput, FindLoggedWorkoutByIdOutput> find,
        IUseCase<DeleteLoggedWorkoutInput> delete,
        Deletions deletions,
        [Description("The workout's id, from list_workouts.")] Guid workoutId,
        [Description("The code from the first call.")] string? confirm = null,
        CancellationToken ct = default) =>
        deletions.Run(server, "workout", workoutId.ToString("N"), confirm,
            async () =>
            {
                var log = (await find.Execute(new FindLoggedWorkoutByIdInput(workoutId), ct)).Log;
                return string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{log.Name} on {log.LoggedAt:yyyy-MM-dd}: {log.LoggedExercises.Count} exercises, {log.LoggedExercises.Sum(e => e.Sets.Count)} sets");
            },
            () => delete.Execute(new DeleteLoggedWorkoutInput(workoutId), ct), ct);

    [McpServerTool(Name = "delete_body_weight", Destructive = true), Description(
        "Delete the weigh-in of a day. Call it without confirm first: nothing is deleted, you get what would go and a confirm code. " +
        "Show that to the user and, only after they say yes, call again with the code.")]
    public static Task<McpDeletion> BodyWeight(
        McpServer server,
        IUseCase<ListBodyMeasurementsInput, ListBodyMeasurementsOutput> list,
        IUseCase<DeleteBodyMeasurementInput> delete,
        Deletions deletions,
        [Description("yyyy-MM-dd, the day of the weigh-in.")] string date,
        [Description("The code from the first call.")] string? confirm = null,
        CancellationToken ct = default)
    {
        var day = McpArguments.Date(date);
        return deletions.Run(server, "body-weight", day.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), confirm,
            async () =>
            {
                var entry = (await list.Execute(new ListBodyMeasurementsInput(day, day), ct)).Entries.FirstOrDefault()
                    ?? throw new McpException($"There is no weigh-in on {date}.");
                return string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{entry.WeightKg:0.##} kg on {date}");
            },
            () => delete.Execute(new DeleteBodyMeasurementInput(day), ct), ct);
    }

    private const string Intro = " Call it without confirm first: nothing is deleted, you get what would go and a confirm code. " +
        "Show that to the user and, only after they say yes, call again with the code.";

    private static readonly System.Globalization.CultureInfo Invariant = System.Globalization.CultureInfo.InvariantCulture;

    [McpServerTool(Name = "delete_food_entry", Destructive = true), Description("Delete one logged food entry." + Intro)]
    public static Task<McpDeletion> FoodEntry(
        McpServer server,
        IUseCase<GetFoodDayInput, GetFoodDayOutput> day,
        IUseCase<DeleteFoodEntryInput, DeleteFoodEntryOutput> delete,
        Deletions deletions,
        [Description("yyyy-MM-dd, the day it was logged.")] string date,
        [Description("The entry's id, from get_food_day.")] Guid entryId,
        [Description("The code from the first call.")] string? confirm = null,
        CancellationToken ct = default)
    {
        var on = McpArguments.Date(date);
        return deletions.Run(server, "food-entry", $"{on:yyyy-MM-dd}|{entryId:N}", confirm,
            async () =>
            {
                var entry = (await day.Execute(new GetFoodDayInput(on), ct)).Day.Entries.FirstOrDefault(e => e.Id == entryId)
                    ?? throw new McpException("Nothing of yours has that id.");
                return string.Create(Invariant, $"{entry.Name} ({entry.Nutrients.Kcal:0} kcal) on {date}");
            },
            () => delete.Execute(new DeleteFoodEntryInput(on, entryId), ct), ct);
    }

    [McpServerTool(Name = "delete_saved_meal", Destructive = true), Description("Delete a saved meal. The food already logged from it stays." + Intro)]
    public static Task<McpDeletion> SavedMeal(
        McpServer server,
        IUseCase<ListSavedMealsInput, ListSavedMealsOutput> list,
        IUseCase<DeleteSavedMealInput> delete,
        Deletions deletions,
        [Description("The saved meal's id, from search_my_foods.")] Guid savedMealId,
        [Description("The code from the first call.")] string? confirm = null,
        CancellationToken ct = default) =>
        deletions.Run(server, "saved-meal", savedMealId.ToString("N"), confirm,
            async () => (await list.Execute(new ListSavedMealsInput(), ct)).Meals.FirstOrDefault(m => m.Id == savedMealId)?.Name
                ?? throw new McpException("Nothing of yours has that id."),
            () => delete.Execute(new DeleteSavedMealInput(savedMealId), ct), ct);

    [McpServerTool(Name = "delete_goal", Destructive = true), Description("Delete a goal. What was logged toward it stays." + Intro)]
    public static Task<McpDeletion> Goal(
        McpServer server,
        IUseCase<GetGoalsInput, GetGoalsOutput> goals,
        IUseCase<DeleteGoalInput> delete,
        Deletions deletions,
        [Description("The goal's id, from get_goals.")] Guid goalId,
        [Description("The code from the first call.")] string? confirm = null,
        CancellationToken ct = default) =>
        deletions.Run(server, "goal", goalId.ToString("N"), confirm,
            async () =>
            {
                var goal = (await goals.Execute(new GetGoalsInput(DateOnly.FromDateTime(DateTime.UtcNow)), ct)).Goals?.FirstOrDefault(g => g.Id == goalId)
                    ?? throw new McpException("Nothing of yours has that id.");
                return string.Create(Invariant, $"{goal.Kind} goal, target {goal.Target:0.##}, {goal.Status}");
            },
            () => delete.Execute(new DeleteGoalInput(goalId), ct), ct);

    [McpServerTool(Name = "delete_template", Destructive = true), Description("Delete a workout template. Workouts logged from it stay." + Intro)]
    public static Task<McpDeletion> Template(
        McpServer server,
        IUseCase<FindWorkoutTemplateByIdInput, FindWorkoutTemplateByIdOutput> find,
        IUseCase<DeleteWorkoutTemplateInput> delete,
        Deletions deletions,
        [Description("The template's id, from list_templates.")] Guid templateId,
        [Description("The code from the first call.")] string? confirm = null,
        CancellationToken ct = default) =>
        deletions.Run(server, "template", templateId.ToString("N"), confirm,
            async () =>
            {
                var template = (await find.Execute(new FindWorkoutTemplateByIdInput(templateId), ct)).Template;
                return $"{template.Name}: {template.TemplateExercises.Count} exercises";
            },
            () => delete.Execute(new DeleteWorkoutTemplateInput(templateId), ct), ct);

    [McpServerTool(Name = "delete_program", Destructive = true), Description("Delete a training program." + Intro)]
    public static Task<McpDeletion> Program(
        McpServer server,
        IUseCase<ListProgramsInput, ListProgramsOutput> list,
        IUseCase<DeleteProgramInput, DeleteProgramOutput> delete,
        Deletions deletions,
        [Description("The program's id, from list_programs.")] Guid programId,
        [Description("The code from the first call.")] string? confirm = null,
        CancellationToken ct = default) =>
        deletions.Run(server, "program", programId.ToString("N"), confirm,
            async () =>
            {
                var program = (await list.Execute(new ListProgramsInput(), ct)).Programs.FirstOrDefault(p => p.Id == programId)
                    ?? throw new McpException("Nothing of yours has that id.");
                return $"{program.Name}: {program.Days.Count} training days a week";
            },
            () => delete.Execute(new DeleteProgramInput(programId), ct), ct);

    [McpServerTool(Name = "delete_custom_exercise", Destructive = true), Description("Delete an exercise the user made. Workouts that used it keep their sets." + Intro)]
    public static Task<McpDeletion> CustomExercise(
        McpServer server,
        IUseCase<FindExerciseByIdInput, FindExerciseByIdOutput> find,
        IUseCase<DeleteCustomExerciseInput> delete,
        Deletions deletions,
        [Description("The exercise's id, from search_exercises.")] Guid exerciseId,
        [Description("The code from the first call.")] string? confirm = null,
        CancellationToken ct = default) =>
        deletions.Run(server, "exercise", exerciseId.ToString("N"), confirm,
            async () => (await find.Execute(new FindExerciseByIdInput(exerciseId), ct)).Exercise.Name,
            () => delete.Execute(new DeleteCustomExerciseInput(exerciseId), ct), ct);

    [McpServerTool(Name = "delete_food", Destructive = true), Description("Delete one of the user's own foods. Entries logged from it stay, with the values they had." + Intro)]
    public static Task<McpDeletion> Food(
        McpServer server,
        IUseCase<ListFoodsInput, ListFoodsOutput> list,
        IUseCase<DeleteFoodInput> delete,
        Deletions deletions,
        [Description("The food's id, from search_my_foods.")] Guid foodId,
        [Description("The code from the first call.")] string? confirm = null,
        CancellationToken ct = default) =>
        deletions.Run(server, "food", foodId.ToString("N"), confirm,
            async () => (await list.Execute(new ListFoodsInput(), ct)).Foods.FirstOrDefault(f => f.Id == foodId)?.Name
                ?? throw new McpException("Nothing of yours has that id."),
            () => delete.Execute(new DeleteFoodInput(foodId), ct), ct);

    [McpServerTool(Name = "undo_import", Destructive = true), Description(
        "Undo one import from list_imports: the workouts, templates, weigh-ins and food it brought in go, and exercises it created unless something else uses them now." + Intro)]
    public static Task<McpDeletion> Import(
        McpServer server,
        IUseCase<ListImportBatchesInput, ListImportBatchesOutput> list,
        IUseCase<UndoImportBatchInput, UndoImportBatchOutput> undo,
        Deletions deletions,
        [Description("The import's id, from list_imports.")] Guid importId,
        [Description("The code from the first call.")] string? confirm = null,
        CancellationToken ct = default) =>
        deletions.Run(server, "import", importId.ToString("N"), confirm,
            async () =>
            {
                var batch = (await list.Execute(new ListImportBatchesInput(), ct)).Imports.FirstOrDefault(b => b.Id == importId)
                    ?? throw new McpException("Nothing of yours has that id.");
                if (batch.UndoneAt is not null) throw new McpException("That import is already undone.");
                return string.Create(Invariant, $"the import of {batch.FileName} ({batch.ImportedAt:yyyy-MM-dd}): {batch.Workouts} workouts, {batch.Templates} templates, {batch.BodyEntries} weigh-ins, {batch.FoodDays} food days");
            },
            () => undo.Execute(new UndoImportBatchInput(importId), ct), ct);
}

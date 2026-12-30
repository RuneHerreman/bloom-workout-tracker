using System.ComponentModel;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Exercises;
using Bloom.Application.Goals;
using Bloom.Application.Health;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Nutrition;
using Bloom.Application.Programs;
using Bloom.Application.Reviews;
using Bloom.Application.SessionPlans;
using Bloom.Application.WorkoutTemplates;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>Changing and creating things by name: workouts, check-ins, goals, templates, programs, foods, exercises (#287, #288).</summary>
[McpServerToolType]
public sealed class ManageTools
{
    public sealed record McpProgramDay(
        [property: Description("Monday to Sunday.")] string Weekday,
        [property: Description("The template's name, from list_templates.")] string Template);

    /// <summary>One progression week, the same four knobs as the program editor's week rows.</summary>
    public sealed record McpProgramWeek(
        [property: Description("Reps in reserve for every working set that week, 0 to 5; left out keeps each template's own.")] int? Rir = null,
        [property: Description("Reps added (or, negative, taken off) every working set, -5 to 5.")] int RepsDelta = 0,
        [property: Description("Working sets added (or, negative, taken off) every exercise, -5 to 5.")] int SetDelta = 0,
        [property: Description("A lighter week: fewer sets.")] bool Deload = false);

    public sealed record McpDone(string Message);

    private static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);

    // ---- workouts

    [McpServerTool(Name = "edit_workout", Destructive = true, Idempotent = true), Description(
        "Fix a logged workout: its name, note (replaces the old one; empty clears it), when it was done, how hard it felt, or whether it is a workout or everyday activity. What is left out stays. Sets are not touched: use log_sets and undo_last_set.")]
    public static Task<EditLoggedWorkoutOutput> EditWorkout(
        IUseCase<EditLoggedWorkoutInput, EditLoggedWorkoutOutput> edit,
        [Description("The workout's id, from list_workouts.")] Guid workoutId,
        string? name = null,
        string? note = null,
        [Description("ISO 8601 date and time it was done.")] string? at = null,
        [Description("Session RPE, 0 to 10.")] int? sessionRpe = null,
        [Description(McpArguments.KindHelp)] string? kind = null,
        CancellationToken ct = default) =>
        edit.Execute(new EditLoggedWorkoutInput(workoutId, name, note, McpArguments.Moment(at)?.UtcDateTime, sessionRpe, McpArguments.Kind(kind)), ct);

    [McpServerTool(Name = "finish_workout", Destructive = true, Idempotent = true), Description(
        "Close a workout off: how hard the session felt (RPE 0 to 10) and, if wanted, a closing note that replaces the old one.")]
    public static Task<EditLoggedWorkoutOutput> FinishWorkout(
        IUseCase<EditLoggedWorkoutInput, EditLoggedWorkoutOutput> edit,
        [Description("The workout's id, from list_workouts.")] Guid workoutId,
        [Description("Session RPE, 0 to 10.")] int sessionRpe,
        string? note = null,
        CancellationToken ct = default) =>
        edit.Execute(new EditLoggedWorkoutInput(workoutId, Note: note, SessionRpe: sessionRpe), ct);

    [McpServerTool(Name = "get_period_summary", ReadOnly = true), Description("Any period of training next to the period before it, with records and the weekly goal.")]
    public static Task<GetPeriodSummaryOutput> Period(
        IUseCase<GetPeriodSummaryInput, GetPeriodSummaryOutput> summary,
        [Description("First day, yyyy-MM-dd.")] string from,
        [Description("Last day, yyyy-MM-dd.")] string to,
        CancellationToken ct = default)
    {
        var (start, end) = McpArguments.Range(from, to, defaultDays: 7, maxDays: 366);
        return summary.Execute(new GetPeriodSummaryInput(start, end), ct);
    }

    // ---- readiness

    [McpServerTool(Name = "check_in", Destructive = true, Idempotent = true), Description(
        "Answer today's readiness check-in. Each answer is 1 to 5, as the app asks them. Answering twice on a day replaces the first answers.")]
    public static Task<SaveWellnessCheckInOutput> CheckIn(
        IUseCase<SaveWellnessCheckInInput, SaveWellnessCheckInOutput> checkIn,
        [Description("1 to 5.")] int fatigue,
        [Description("1 to 5.")] int sleepQuality,
        [Description("1 to 5.")] int soreness,
        [Description("1 to 5.")] int stress,
        [Description("1 to 5.")] int mood,
        [Description("yyyy-MM-dd; today when left out.")] string? date = null,
        CancellationToken ct = default) =>
        checkIn.Execute(new SaveWellnessCheckInInput(McpArguments.OptionalDate(date) ?? Today, fatigue, sleepQuality, soreness, stress, mood), ct);

    [McpServerTool(Name = "suggest_weight", ReadOnly = true), Description(
        "Whether to hold the weights in today's session: low when the measurements or the check-in are clearly below the user's own normal, with the reasons. The weights themselves: get_session_plan.")]
    public static Task<GetSessionReadinessOutput> SuggestWeight(
        IUseCase<GetSessionReadinessInput, GetSessionReadinessOutput> readiness, CancellationToken ct) =>
        readiness.Execute(new GetSessionReadinessInput(Today), ct);

    [McpServerTool(Name = "get_session_plan", ReadOnly = true), Description(
        "A template as a session on a day, set by set: warm-ups, then each working set's reps, RIR and suggested weight from the user's logs " +
        "(top set and back-offs, or the same RIR every set), with the running program's week and deload applied, and easing after a break or " +
        "on a low-readiness day. Weights are rounded down to each exercise's weightStep (chosen or learned from the logs). Weights is false when weight suggestions are off. Missing says why an exercise has no weights.")]
    public static async Task<GetSessionPlanOutput> SessionPlan(
        IUseCase<GetSessionPlanInput, GetSessionPlanOutput> plan,
        IUseCase<FindUserWorkoutTemplatesInput, FindUserWorkoutTemplatesOutput> templates,
        IUseCase<ListProgramsInput, ListProgramsOutput> programs,
        IUseCase<GetUpNextInput, GetUpNextOutput> upNext,
        [Description("The template's name, from list_templates. Left out: what the running program has on that day, else what's up next.")] string? template = null,
        [Description("yyyy-MM-dd; today when left out.")] string? date = null,
        CancellationToken ct = default)
    {
        var day = McpArguments.OptionalDate(date) ?? Today;
        Guid id;
        if (template is not null)
        {
            var all = (await templates.Execute(new FindUserWorkoutTemplatesInput(null), ct)).Templates;
            var hits = all.Where(t => string.Equals(t.Name, template, StringComparison.OrdinalIgnoreCase)).ToList();
            if (hits.Count == 0) hits = [.. all.Where(t => t.Name.Contains(template, StringComparison.OrdinalIgnoreCase))];
            if (hits.Count != 1)
                throw new McpException(hits.Count == 0
                    ? $"No template is called '{template}'. Try list_templates."
                    : $"'{template}' could be: {string.Join(", ", hits.Select(t => t.Name).Take(10))}. Use the full name.");
            id = hits[0].Id;
        }
        else
        {
            var running = (await programs.Execute(new ListProgramsInput(), ct)).Programs.FirstOrDefault(p => p.StartDate is not null);
            var onDay = running?.Days.FirstOrDefault(d => d.Weekday == day.DayOfWeek.ToString())?.TemplateId;
            id = onDay ?? (await upNext.Execute(new GetUpNextInput(), ct)).Next?.TemplateId
                ?? throw new McpException("Nothing is planned that day and there is no template to do next. Name a template.");
        }
        return await plan.Execute(new GetSessionPlanInput(id, day), ct);
    }

    // ---- goals

    [McpServerTool(Name = "create_goal", Destructive = false), Description(
        "Set a goal. Kind is BodyWeight, BodyFat, Lift, CardioTime, Frequency or Distance. Where it starts from comes from what is logged. A lift or cardio time needs the exercise's name.")]
    public static async Task<CreateGoalOutput> CreateGoal(
        IUseCase<CreateGoalInput, CreateGoalOutput> create,
        IUseCase<SearchExerciseCatalogInput, SearchExerciseCatalogOutput> catalog,
        string kind,
        [Description("The number to reach: kg, percent, minutes, sessions or km, by kind.")] decimal target,
        [Description("yyyy-MM-dd.")] string? deadline = null,
        [Description("For Lift and CardioTime: the exercise's name.")] string? exercise = null,
        [Description("For Lift: the reps the target weight is for.")] int? reps = null,
        [Description("For CardioTime: the distance in km.")] decimal? distanceKm = null,
        [Description("For Frequency and Distance: how many weeks it counts over.")] int? periods = null,
        CancellationToken ct = default)
    {
        Guid? id = exercise is null ? null : (await Resolve(catalog, exercise, ct)).Id;
        return await create.Execute(new CreateGoalInput(kind, target, Today, McpArguments.OptionalDate(deadline), id, reps, distanceKm, periods), ct);
    }

    [McpServerTool(Name = "extend_goal", Destructive = true, Idempotent = true), Description("Give a goal a later deadline.")]
    public static async Task<McpDone> ExtendGoal(
        IUseCase<ExtendGoalInput> extend,
        [Description("The goal's id, from get_goals.")] Guid goalId,
        [Description("The new deadline, yyyy-MM-dd.")] string deadline,
        CancellationToken ct = default)
    {
        await extend.Execute(new ExtendGoalInput(goalId, McpArguments.Date(deadline), Today), ct);
        return new McpDone("The deadline is changed.");
    }

    [McpServerTool(Name = "archive_goal", Destructive = true, Idempotent = true), Description("Archive a goal: it stops counting, and what was logged stays. Use delete_goal to remove it for good.")]
    public static async Task<McpDone> ArchiveGoal(
        IUseCase<ArchiveGoalInput> archive,
        [Description("The goal's id, from get_goals.")] Guid goalId,
        CancellationToken ct = default)
    {
        await archive.Execute(new ArchiveGoalInput(goalId), ct);
        return new McpDone("The goal is archived.");
    }

    // ---- templates and programs

    [McpServerTool(Name = "save_template", Destructive = true), Description(
        "Create a workout template from exercise names, or replace one (pass its id). The sets are the plan: reps, or distance and time for cardio; " +
        "a set can be marked W (warm-up), D (drop set) or F (to failure), and an exercise can say how its weights are suggested (loadStyle, backOffPercent). " +
        "An unclear exercise name saves nothing and returns the candidates.")]
    public static Task<SaveTemplateByNameOutput> SaveTemplate(
        IUseCase<SaveTemplateByNameInput, SaveTemplateByNameOutput> save,
        string name,
        IReadOnlyList<NamedExerciseRequest> exercises,
        [Description("The template to replace, from list_templates; a new template when left out.")] Guid? templateId = null,
        CancellationToken ct = default) =>
        save.Execute(new SaveTemplateByNameInput(templateId, name, exercises), ct);

    [McpServerTool(Name = "save_program", Destructive = true), Description(
        "Create a training program from templates, or change one (pass its id): which template falls on which weekday and what each week asks " +
        "(RIR, reps and sets up or down, deload), like the program editor. Changing one, what is left out stays: pass only weekPlan to change the weeks. " +
        "The editor's starting points, week by week as (rir, repsDelta, setDelta, deload): Hypertrophy (3), (2), (1,0,+1), (0,0,+1), deload (4); " +
        "Strength (2), (2,-1), (1,-2), (1,-3), deload (4); Peak (1,-3,-1), (0,-4,-1), deload (4).")]
    public static async Task<SaveProgramOutput> SaveProgram(
        IUseCase<SaveProgramInput, SaveProgramOutput> save,
        IUseCase<ListProgramsInput, ListProgramsOutput> programs,
        IUseCase<FindUserWorkoutTemplatesInput, FindUserWorkoutTemplatesOutput> templates,
        [Description("Needed for a new program; a changed one keeps its name when left out.")] string? name = null,
        [Description("Needed for a new program; a changed one keeps its days when left out. One template per weekday.")] IReadOnlyList<McpProgramDay>? days = null,
        [Description("The program to change, from list_programs; a new program when left out.")] Guid? programId = null,
        [Description("Plain weeks without progression (1 to 16), when weekPlan is left out. A changed program keeps its own weeks when both are left out; a new one gets 4.")] int? weeks = null,
        [Description("Every week of the program in order (1 to 16), replacing its weeks. Takes the place of weeks.")] IReadOnlyList<McpProgramWeek>? weekPlan = null,
        CancellationToken ct = default)
    {
        if (weeks is not null && weekPlan is not null) throw new McpException("Pass weeks or weekPlan, not both.");
        if (weeks is < 1 or > 16 || weekPlan?.Count is < 1 or > 16) throw new McpException("A program lasts 1 to 16 weeks.");

        var existing = programId is { } id
            ? (await programs.Execute(new ListProgramsInput(), ct)).Programs.FirstOrDefault(p => p.Id == id)
                ?? throw new McpException("Nothing of yours has that id.")
            : null;
        if (existing is null && (string.IsNullOrWhiteSpace(name) || days is not { Count: > 0 }))
            throw new McpException("A new program needs a name and its days.");

        IReadOnlyList<ProgramDayData> resolved = existing?.Days ?? [];
        if (days is not null)
        {
            var all = (await templates.Execute(new FindUserWorkoutTemplatesInput(null), ct)).Templates;
            var picked = new List<ProgramDayData>();
            foreach (var day in days)
            {
                var hits = all.Where(t => string.Equals(t.Name, day.Template, StringComparison.OrdinalIgnoreCase)).ToList();
                if (hits.Count == 0) hits = [.. all.Where(t => t.Name.Contains(day.Template, StringComparison.OrdinalIgnoreCase))];
                if (hits.Count != 1)
                    throw new McpException(hits.Count == 0
                        ? $"No template is called '{day.Template}'. Try list_templates."
                        : $"'{day.Template}' could be: {string.Join(", ", hits.Select(t => t.Name).Take(10))}. Use the full name.");
                picked.Add(new ProgramDayData(day.Weekday, hits[0].Id, false, false));
            }
            resolved = picked;
        }

        IReadOnlyList<ProgramWeekData> plan =
            weekPlan is not null ? [.. weekPlan.Select(w => new ProgramWeekData(w.Rir, w.RepsDelta, w.SetDelta, w.Deload, null))]
            : weeks is not null || existing is null ? [.. Enumerable.Range(0, weeks ?? 4).Select(_ => new ProgramWeekData(null, 0, 0, false, null))]
            : existing.Weeks;
        return await save.Execute(new SaveProgramInput(programId, name ?? existing!.Name, resolved, plan), ct);
    }

    [McpServerTool(Name = "start_program", Destructive = true, Idempotent = true), Description("Start a program on a date, or stop it (leave the date out). It can repeat when it ends.")]
    public static Task<SetProgramStartOutput> StartProgram(
        IUseCase<SetProgramStartInput, SetProgramStartOutput> start,
        [Description("The program's id, from list_programs.")] Guid programId,
        [Description("yyyy-MM-dd; left out stops the program.")] string? startDate = null,
        bool repeats = false,
        CancellationToken ct = default) =>
        start.Execute(new SetProgramStartInput(programId, McpArguments.OptionalDate(startDate), repeats), ct);

    [McpServerTool(Name = "move_program_workout", Destructive = true), Description("Move one planned workout to another day in its week, or skip it (leave 'to' out). Other weeks stay.")]
    public static Task<MoveProgramWorkoutOutput> MoveProgramWorkout(
        IUseCase<MoveProgramWorkoutInput, MoveProgramWorkoutOutput> move,
        [Description("The program's id.")] Guid programId,
        [Description("The day it was planned on, yyyy-MM-dd.")] string date,
        [Description("Where it goes, yyyy-MM-dd; left out skips it, the same day puts it back.")] string? to = null,
        CancellationToken ct = default) =>
        move.Execute(new MoveProgramWorkoutInput(programId, McpArguments.Date(date), McpArguments.OptionalDate(to)), ct);

    // ---- foods and exercises

    [McpServerTool(Name = "update_food_entry", Destructive = true, Idempotent = true), Description(
        "Change a logged food entry: the amount (grams, or servings), the name, or the values. What is left out stays.")]
    public static async Task<UpdateFoodEntryOutput> UpdateFoodEntry(
        IUseCase<UpdateFoodEntryInput, UpdateFoodEntryOutput> update,
        IUseCase<GetFoodDayInput, GetFoodDayOutput> day,
        [Description("yyyy-MM-dd, the day it was logged.")] string date,
        [Description("The entry's id, from get_food_day.")] Guid entryId,
        decimal? grams = null,
        string? servingName = null,
        decimal? servingCount = null,
        string? name = null,
        [Description("New values for the amount as eaten; replaces what was there.")] NutrientsData? nutrients = null,
        CancellationToken ct = default)
    {
        var on = McpArguments.Date(date);
        var entry = (await day.Execute(new GetFoodDayInput(on), ct)).Day.Entries.FirstOrDefault(e => e.Id == entryId)
            ?? throw new McpException("Nothing of yours has that id.");
        // A quick add has no food behind it, so a rename must carry its values along.
        if (entry.FoodId is null && nutrients is null) nutrients = entry.Nutrients;
        return await update.Execute(new UpdateFoodEntryInput(on, entryId, grams, servingName, servingCount, name, nutrients), ct);
    }

    [McpServerTool(Name = "update_food", Destructive = true, Idempotent = true), Description(
        "Change one of the user's foods: name, brand and the values per 100 g. Days already logged keep the values they had.")]
    public static async Task<UpdateFoodOutput> UpdateFood(
        IUseCase<UpdateFoodInput, UpdateFoodOutput> update,
        IUseCase<ListFoodsInput, ListFoodsOutput> foods,
        [Description("The food's id, from search_my_foods.")] Guid foodId,
        string? name = null,
        string? brand = null,
        [Description("New values per 100 g; replaces what was there.")] NutrientsData? per100G = null,
        CancellationToken ct = default)
    {
        var current = (await foods.Execute(new ListFoodsInput(), ct)).Foods.FirstOrDefault(f => f.Id == foodId)
            ?? throw new McpException("Nothing of yours has that id.");
        return await update.Execute(new UpdateFoodInput(
            foodId, string.IsNullOrWhiteSpace(name) ? current.Name : name, brand ?? current.Brand, per100G ?? current.Per100G,
            current.Servings, current.Icon, current.Barcodes), ct);
    }

    [McpServerTool(Name = "update_custom_exercise", Destructive = true, Idempotent = true), Description("Change an exercise the user made. What is left out stays.")]
    public static async Task<McpDone> UpdateCustomExercise(
        IUseCase<UpdateCustomExerciseInput> update,
        IUseCase<FindExerciseByIdInput, FindExerciseByIdOutput> find,
        [Description("The exercise's id, from search_exercises.")] Guid exerciseId,
        string? name = null,
        string? description = null,
        [Description("The muscles it works.")] IReadOnlyList<string>? targetMuscles = null,
        [Description("The one or two of its muscles it mainly works; the others help. Left out: the main ones it had that are still listed, else the first.")]
        IReadOnlyList<string>? mainMuscles = null,
        CancellationToken ct = default)
    {
        var current = (await find.Execute(new FindExerciseByIdInput(exerciseId), ct)).Exercise;
        List<string> muscles = targetMuscles is null ? [.. current.TargetMuscles.Select(m => m.Value)] : [.. targetMuscles];
        List<string> main = mainMuscles is not null
            ? [.. mainMuscles]
            : [.. current.TargetMuscles.Where(m => m.IsMain && muscles.Contains(m.Value, StringComparer.OrdinalIgnoreCase)).Select(m => m.Value)];
        await update.Execute(new UpdateCustomExerciseInput(
            exerciseId, string.IsNullOrWhiteSpace(name) ? current.Name : name, description ?? current.Description, current.Type,
            muscles, current.BodyweightShare, main, current.Discipline), ct);
        return new McpDone("The exercise is changed.");
    }

    private static async Task<Bloom.Application.Contracts.ExerciseData> Resolve(
        IUseCase<SearchExerciseCatalogInput, SearchExerciseCatalogOutput> catalog, string name, CancellationToken ct)
    {
        var found = (await catalog.Execute(new SearchExerciseCatalogInput(name, null, null), ct)).Exercises;
        var exact = found.Where(e => string.Equals(e.Name, name, StringComparison.OrdinalIgnoreCase)).ToList();
        return exact.Count == 1 ? exact[0]
            : found.Count == 1 ? found[0]
            : throw new McpException(found.Count == 0
                ? $"No exercise is called '{name}'. Try search_exercises."
                : $"'{name}' could be: {string.Join(", ", found.Select(e => e.Name).Take(10))}. Ask again with the full name.");
    }
}

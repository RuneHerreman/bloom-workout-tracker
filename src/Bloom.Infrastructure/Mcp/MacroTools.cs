using System.ComponentModel;
using System.Globalization;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Nutrition;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>The weekly check-in the assistant walks through, a week's real balance and setting a cut or bulk (#291). Driving adapters: they only call use cases.</summary>
[McpServerToolType]
public sealed class MacroTools
{
    private const string TodayArgument = "yyyy-MM-dd, the user's local date; today when left out.";

    private static DateOnly Today(string? today) => McpArguments.OptionalDate(today) ?? DateOnly.FromDateTime(DateTime.UtcNow);

    /// <summary>The check-in waiting and why it proposes what it does.</summary>
    /// <param name="Enabled">False when Nutrition or Weekly check-in is off.</param>
    /// <param name="Why">Plain sentences: the expenditure, the weight trend, the goal's rate and whether a limit or the minimum held the change.</param>
    public sealed record CheckInView(bool Enabled, NutritionGoalData? Goal, CheckInData? CheckIn, IReadOnlyList<string> Why, string? Note);

    /// <param name="Changes">What changed, in words; empty when nothing did.</param>
    public sealed record TargetsChange(NutritionTargetsData? Before, NutritionTargetsData? After, IReadOnlyList<string> Changes);

    /// <param name="Answer">Accepted or Skipped.</param>
    public sealed record AnsweredCheckIn(string Answer, CheckInData CheckIn, TargetsChange Targets);

    /// <param name="Goal">As saved.</param>
    /// <param name="CheckIn">This week's check-in worked out for the new goal; null when the weekly check-in is off.</param>
    /// <param name="Applied">The targets changed to the check-in's proposal.</param>
    public sealed record GoalSet(NutritionGoalData Goal, CheckInData? CheckIn, bool Applied, TargetsChange Targets, IReadOnlyList<string> Why, string? Note);

    [McpServerTool(Name = "get_check_in", ReadOnly = true), Description(
        "The weekly nutrition check-in that waits for an answer: the targets it proposes (kcal and macros) next to the current ones, and why " +
        "(the expenditure estimate, the weight trend, the goal's rate, a safety limit). Nothing waiting: say so, run_check_in works one out now. " +
        "Then answer_check_in accepts or skips it.")]
    public static async Task<CheckInView> GetCheckIn(
        IUseCase<GetWeeklyCheckInInput, GetWeeklyCheckInOutput> check,
        IUseCase<GetExpenditureInput, GetExpenditureOutput> expenditure,
        [Description(TodayArgument)] string? today = null,
        CancellationToken ct = default)
    {
        var shown = await check.Execute(new GetWeeklyCheckInInput(), ct);
        if (!shown.Enabled) return new CheckInView(false, null, null, [], "The weekly check-in is turned off in Bloom's settings.");
        if (shown.CheckIn is null)
            return new CheckInView(true, shown.Goal, null, [], shown.Goal is null
                ? "No goal is set yet: set_nutrition_goal sets one and works out the first check-in."
                : "No check-in is waiting. run_check_in works this week's out now.");
        return new CheckInView(true, shown.Goal, shown.CheckIn, await Why(expenditure, shown.Goal, shown.CheckIn, Today(today), ct), null);
    }

    [McpServerTool(Name = "run_check_in"), Description(
        "Work out this week's nutrition check-in right now instead of waiting for the check-in day (after changing the goal, say). " +
        "A waiting one is worked out again; one already answered this week comes back as it is. Needs a goal. Changes no targets: answer_check_in does.")]
    public static async Task<CheckInView> RunCheckIn(
        IUseCase<RunCheckInInput, RunCheckInOutput> run,
        IUseCase<GetWeeklyCheckInInput, GetWeeklyCheckInOutput> check,
        IUseCase<GetExpenditureInput, GetExpenditureOutput> expenditure,
        [Description(TodayArgument)] string? today = null,
        CancellationToken ct = default)
    {
        var on = Today(today);
        var made = (await run.Execute(new RunCheckInInput(on), ct)).CheckIn;
        var goal = (await check.Execute(new GetWeeklyCheckInInput(), ct)).Goal;
        return new CheckInView(true, goal, made, await Why(expenditure, goal, made, on, ct),
            made.Status == "Pending" ? null : $"This week's check-in was already {made.Status.ToLowerInvariant()}.");
    }

    [McpServerTool(Name = "answer_check_in"), Description(
        "Answer the waiting weekly check-in: 'accept' makes its proposal (or the user's own kcal and macros, when given) the daily targets from today on, " +
        "'skip' leaves the targets as they are. Says what the targets were and what they are. Earlier days keep theirs.")]
    public static async Task<AnsweredCheckIn> AnswerCheckIn(
        IUseCase<GetWeeklyCheckInInput, GetWeeklyCheckInOutput> check,
        IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput> targets,
        IUseCase<AcceptCheckInInput, AcceptCheckInOutput> accept,
        IUseCase<SkipCheckInInput, SkipCheckInOutput> skip,
        [Description("accept or skip.")] string answer,
        [Description("The check-in's id; the waiting one when left out.")] Guid? checkInId = null,
        [Description("Accepting with your own figures instead of the proposal: all four are needed.")] int? kcal = null,
        int? proteinG = null,
        int? carbsG = null,
        int? fatG = null,
        [Description("yyyy-MM-dd, the first day the targets apply to; today when left out.")] string? from = null,
        CancellationToken ct = default)
    {
        var accepting = answer.Trim().ToLowerInvariant() switch
        {
            "accept" => true,
            "skip" => false,
            _ => throw new McpException("The answer is 'accept' or 'skip'."),
        };
        var waiting = (await check.Execute(new GetWeeklyCheckInInput(), ct)).CheckIn;
        var id = checkInId ?? waiting?.Id ?? throw new McpException("No check-in is waiting. run_check_in works one out.");
        var before = (await targets.Execute(new GetNutritionTargetsInput(), ct)).Targets;

        if (!accepting)
        {
            var skipped = (await skip.Execute(new SkipCheckInInput(id), ct)).CheckIn;
            return new AnsweredCheckIn("Skipped", skipped, new TargetsChange(before, before, ["Targets stay as they are."]));
        }

        var given = new[] { kcal, proteinG, carbsG, fatG };
        if (given.Any(g => g is not null) && given.Any(g => g is null))
            throw new McpException("Own figures need kcal, proteinG, carbsG and fatG together.");
        var edited = kcal is { } k ? new NutritionTargetsInput(k, proteinG!.Value, carbsG!.Value, fatG!.Value) : null;
        var changed = (await accept.Execute(new AcceptCheckInInput(id, Today(from), edited), ct)).Targets;
        var accepted = waiting is { } w && w.Id == id ? w with { Status = "Accepted" } : waiting ?? throw new McpException("Nothing of yours has that id.");
        return new AnsweredCheckIn("Accepted", accepted, Difference(before, changed));
    }

    [McpServerTool(Name = "get_energy_balance", ReadOnly = true), Description(
        "Per week: what the user burned against what they ate, from their food log, weigh-ins, workouts and steps, with the verdict (deficit, " +
        "maintenance or surplus) and the weight change a week that balance means; and per day. Only days with a complete food log count; today never. " +
        "Says what is missing (weight, height, birth date) when it cannot be worked out.")]
    public static async Task<EnergyBalanceView> GetEnergyBalance(
        IUseCase<GetEnergyBalanceInput, GetEnergyBalanceOutput> balance,
        [Description("How many weeks, ending with the week of 'date'. Default 4, at most 12.")] int weeks = 4,
        [Description("Any day of the last week asked for; today when left out.")] string? date = null,
        [Description(TodayArgument)] string? today = null,
        CancellationToken ct = default)
    {
        var now = Today(today);
        var shown = (await balance.Execute(new GetEnergyBalanceInput(now, McpArguments.OptionalDate(date) ?? now, weeks), ct)).Balance;
        return shown is null
            ? new EnergyBalanceView(false, null, "Energy balance is turned off in Bloom's settings.")
            : new EnergyBalanceView(true, shown, shown.Missing.Count == 0 ? null : $"Not enough to work out resting energy: {string.Join(", ", shown.Missing)} missing in the profile or weigh-ins.");
    }

    public sealed record EnergyBalanceView(bool Enabled, EnergyBalanceData? Balance, string? Note);

    [McpServerTool(Name = "get_expenditure", ReadOnly = true), Description(
        "What Bloom estimates the user burns a day, how sure it is (Formula, Low, Medium, High) and why not more, with the weeks behind it: " +
        "average intake over complete days, estimated expenditure and the weight trend.")]
    public static async Task<ExpenditureView> GetExpenditure(
        IUseCase<GetExpenditureInput, GetExpenditureOutput> expenditure,
        [Description("How many weeks, this one included. Default 4, at most 104.")] int weeks = 4,
        [Description(TodayArgument)] string? today = null,
        CancellationToken ct = default)
    {
        var shown = (await expenditure.Execute(new GetExpenditureInput(Today(today), weeks), ct)).Expenditure;
        return new ExpenditureView(shown is not null, shown, shown is null ? "The expenditure estimate is turned off in Bloom's settings." : null);
    }

    public sealed record ExpenditureView(bool Enabled, ExpenditureData? Expenditure, string? Note);

    [McpServerTool(Name = "set_nutrition_goal"), Description(
        "Set a cut, bulk or maintenance ('cut at 0.5 kg a week'): the rate is kgPerWeek (turned into % of the trend weight) or ratePct directly. " +
        "Then, like the macro page, this week's check-in is worked out from the expenditure estimate and, unless applyTargets is false, accepted: " +
        "THE DAILY TARGETS CHANGE from today on (earlier days keep theirs). Says what the targets were and what they are. " +
        "Without the weekly check-in (off, or already answered this week) the targets stay: set_nutrition_targets sets them by hand. " +
        "Anything not given stays as the current goal has it (protein 2 g/kg, balanced split, Monday check-in at first).")]
    public static async Task<GoalSet> SetGoal(
        IUseCase<GetWeeklyCheckInInput, GetWeeklyCheckInOutput> check,
        IUseCase<GetExpenditureInput, GetExpenditureOutput> expenditure,
        IUseCase<SetNutritionGoalInput, SetNutritionGoalOutput> set,
        IUseCase<RunCheckInInput, RunCheckInOutput> run,
        IUseCase<AcceptCheckInInput, AcceptCheckInOutput> accept,
        IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput> targets,
        [Description("Lose, Maintain or Gain.")] string goal,
        [Description("The weight change wanted a week, in kg (always positive; the goal says the direction).")] decimal? kgPerWeek = null,
        [Description("The rate as % of body weight a week, instead of kgPerWeek.")] decimal? ratePct = null,
        [Description("g protein per kg body weight.")] decimal? proteinPerKg = null,
        [Description("Balanced, LowFat or LowCarb.")] string? split = null,
        [Description("The weekday of the weekly check-in, Monday … Sunday.")] string? checkInDay = null,
        [Description("The weight to reach, in kg; the check-in suggests maintenance once the trend gets there.")] decimal? targetWeightKg = null,
        [Description("False: set the goal and show the proposal, but leave the targets alone.")] bool applyTargets = true,
        [Description(TodayArgument)] string? today = null,
        CancellationToken ct = default)
    {
        var on = Today(today);
        var current = (await check.Execute(new GetWeeklyCheckInInput(), ct)).Goal;
        var maintain = string.Equals(goal.Trim(), "Maintain", StringComparison.OrdinalIgnoreCase);
        var rate = maintain ? 0 : ratePct ?? await PercentOf(expenditure, kgPerWeek, on, current, ct);
        var saved = (await set.Execute(new SetNutritionGoalInput(
            goal.Trim(), rate, proteinPerKg ?? current?.ProteinPerKg ?? 2.0m, split ?? current?.Split ?? "Balanced",
            checkInDay ?? current?.CheckInDay ?? "Monday", current?.TrainingShiftPct, on, targetWeightKg ?? current?.TargetWeightKg), ct)).Goal;

        var before = (await targets.Execute(new GetNutritionTargetsInput(), ct)).Targets;
        if ((await check.Execute(new GetWeeklyCheckInInput(), ct)).Enabled is false)
            return new GoalSet(saved, null, false, new TargetsChange(before, before, ["Targets stay as they are."]), [],
                "The weekly check-in is turned off, so the targets are untouched: set_nutrition_targets sets them by hand.");

        var made = (await run.Execute(new RunCheckInInput(on), ct)).CheckIn;
        var why = await Why(expenditure, saved, made, on, ct);
        if (made.Status != "Pending")
            return new GoalSet(saved, made, false, new TargetsChange(before, before, ["Targets stay as they are."]), why,
                $"This week's check-in was already {made.Status.ToLowerInvariant()}, so it was not worked out again and the targets are untouched: set_nutrition_targets sets them by hand.");
        if (!applyTargets)
            return new GoalSet(saved, made, false, new TargetsChange(before, before, ["Targets stay as they are."]), why,
                "The targets are untouched; answer_check_in accepts the proposal.");

        var after = (await accept.Execute(new AcceptCheckInInput(made.Id, on, null), ct)).Targets;
        return new GoalSet(saved, made with { Status = "Accepted" }, true, Difference(before, after), why, null);
    }

    [McpServerTool(Name = "set_nutrition_targets"), Description(
        "Set the daily calorie and macro targets by hand from today on (earlier days keep theirs): THIS CHANGES THE TARGETS. " +
        "Says what they were and what they are. Calories 800 to 10000, grams per macro 0 to 2000.")]
    public static async Task<TargetsChange> SetTargets(
        IUseCase<SetNutritionTargetsInput, SetNutritionTargetsOutput> set,
        IUseCase<GetNutritionTargetsInput, GetNutritionTargetsOutput> targets,
        int kcal,
        int proteinG,
        int carbsG,
        int fatG,
        [Description("yyyy-MM-dd, the first day they apply to; today when left out.")] string? from = null,
        CancellationToken ct = default)
    {
        var before = (await targets.Execute(new GetNutritionTargetsInput(), ct)).Targets;
        var after = (await set.Execute(new SetNutritionTargetsInput(kcal, proteinG, carbsG, fatG, McpArguments.OptionalDate(from)), ct)).Targets;
        return Difference(before, after);
    }

    [McpServerTool(Name = "set_nutrient_targets"), Description(
        "Set the user's own goal (min, aim for at least) and limit (max, stay under) for nutrients other than energy and macros, by catalog key " +
        "(see get_nutrients), from a day on; 'off' drops a nutrient's target. THIS REPLACES the list of own targets: nutrients not named go back " +
        "to the reference values, an empty list resets all. Needs calorie targets first.")]
    public static Task<SetNutrientTargetsOutput> SetNutrients(
        IUseCase<SetNutrientTargetsInput, SetNutrientTargetsOutput> set,
        NutrientTarget[] nutrients,
        [Description("yyyy-MM-dd, the first day they apply to; today when left out.")] string? from = null,
        CancellationToken ct = default) =>
        set.Execute(new SetNutrientTargetsInput([.. nutrients.Select(n => new NutrientTargetChange(n.Key, n.Min, n.Max, n.Off))], McpArguments.OptionalDate(from)), ct);

    public sealed record NutrientTarget(
        [property: Description("The nutrient's catalog key.")] string Key,
        [property: Description("Aim for at least this much, in the catalog's unit.")] decimal? Min = null,
        [property: Description("Stay under this.")] decimal? Max = null,
        [property: Description("True: no target for this nutrient at all.")] bool Off = false);

    /// <summary>A rate in kg a week as % of the trend weight, the unit the goal keeps.</summary>
    private static async Task<decimal> PercentOf(
        IUseCase<GetExpenditureInput, GetExpenditureOutput> expenditure, decimal? kgPerWeek, DateOnly today, NutritionGoalData? current, CancellationToken ct)
    {
        if (kgPerWeek is null) return current?.RatePct ?? throw new McpException("Say the rate: kgPerWeek or ratePct.");
        var weight = (await expenditure.Execute(new GetExpenditureInput(today, 4), ct)).Expenditure?.Weeks.LastOrDefault(w => w.TrendKg is not null)?.TrendKg;
        if (weight is not > 0)
            throw new McpException("Bloom has no weight trend to turn kg into % of body weight: log a weigh-in or give ratePct.");
        return Math.Round(kgPerWeek.Value / weight.Value * 100, 2);
    }

    private static async Task<IReadOnlyList<string>> Why(
        IUseCase<GetExpenditureInput, GetExpenditureOutput> expenditure, NutritionGoalData? goal, CheckInData checkIn, DateOnly today, CancellationToken ct)
    {
        var why = new List<string> { $"Your expenditure is estimated at {checkIn.ExpenditureKcal} kcal a day." };
        var shown = (await expenditure.Execute(new GetExpenditureInput(today, 4), ct)).Expenditure;
        if (shown?.Weeks.LastOrDefault(w => w.TrendKg is not null)?.TrendKg is { } trend)
            why.Add($"Your weight trend is {trend.ToString("0.0", CultureInfo.InvariantCulture)} kg.");
        if (shown is { Quality: var quality, Reason: { } reason })
            why.Add($"The estimate is {quality} quality ({reason}).");
        if (goal is not null)
            why.Add(goal.Goal == "Maintain" ? "The goal is to maintain: calories match the expenditure."
                : $"The goal is to {goal.Goal.ToLowerInvariant()} {goal.RatePct.ToString("0.##", CultureInfo.InvariantCulture)} % of body weight a week.");
        if (checkIn.FloorApplied) why.Add("The goal would go below the safe minimum (resting energy × 1.1), so the minimum is proposed.");
        else if (checkIn.Limited) why.Add($"The change is held to {CheckInMath.MaxWeeklyChange} kcal a week so one odd week doesn't swing it.");
        if (checkIn.PreviousKcal is { } previous)
            why.Add($"Current target {previous} kcal → proposed {checkIn.Kcal} kcal ({checkIn.ProteinG} g protein, {checkIn.CarbsG} g carbs, {checkIn.FatG} g fat).");
        else
            why.Add($"Proposed {checkIn.Kcal} kcal ({checkIn.ProteinG} g protein, {checkIn.CarbsG} g carbs, {checkIn.FatG} g fat); no targets were set before.");
        return why;
    }

    private static TargetsChange Difference(NutritionTargetsData? before, NutritionTargetsData after)
    {
        var changes = new List<string>();
        void Line(string name, int? was, int now, string unit)
        {
            if (was != now) changes.Add(was is null ? $"{name}: {now} {unit}" : $"{name}: {was} → {now} {unit}");
        }
        Line("Calories", before?.Kcal, after.Kcal, "kcal");
        Line("Protein", before?.ProteinG, after.ProteinG, "g");
        Line("Carbs", before?.CarbsG, after.CarbsG, "g");
        Line("Fat", before?.FatG, after.FatG, "g");
        if (changes.Count == 0) changes.Add("The targets are the same as before.");
        return new TargetsChange(before, after, changes);
    }
}

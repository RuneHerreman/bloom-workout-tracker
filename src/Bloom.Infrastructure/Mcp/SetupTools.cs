using System.ComponentModel;
using System.Globalization;
using System.Reflection;
using System.Text.Json;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.Leaderboard;
using Bloom.Application.LoggedWorkouts;
using Bloom.Application.Users;
using Bloom.Application.WorkoutTemplates;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>Gear, shared templates, import history, the leaderboard and settings (#295).</summary>
[McpServerToolType]
public sealed class SetupTools
{
    public sealed record McpGear(IReadOnlyList<McpGearItem> Gear, IReadOnlyList<string> Icons);

    public sealed record McpGearItem(string Name, string? Icon, int? LimitKm);

    /// <param name="Changed">False when nothing was changed: the name was unclear, then <paramref name="Candidates"/> holds the gear.</param>
    public sealed record McpGearChange(bool Changed, string Message, IReadOnlyList<string> Gear, IReadOnlyList<string> Candidates);

    public sealed record McpLeaderboardEntry(int Rank, string Username, bool IsYou, decimal VolumeKg, int NewPrs, int ActiveDays, int Workouts);

    public sealed record McpLeaderboard(int Year, int Month, IReadOnlyList<McpLeaderboardEntry> Entries, bool YouAreHidden);

    public sealed record McpSettingChange(bool Changed, string Message, string? Setting, string? Old, string? New, IReadOnlyList<string> Candidates);

    private static readonly JsonSerializerOptions FileJson = new(JsonSerializerDefaults.Web);

    // ---- gear

    [McpServerTool(Name = "get_gear", ReadOnly = true), Description("The user's gear (shoes, bikes, belts, ...) with the icon picked for each and after how many km it is due (limitKm; 0: never, null: about 700 km for running shoes, else no limit).")]
    public static async Task<McpGear> GetGear(IUseCase<GetCurrentUserInput, GetCurrentUserOutput> me, CancellationToken ct)
    {
        var user = (await me.Execute(new GetCurrentUserInput(), ct)).User;
        return new McpGear(user.Gear.Select(g => new McpGearItem(g, user.GearIcons.GetValueOrDefault(g), user.GearLimits.TryGetValue(g, out var km) ? km : null)).ToList(), GearKinds.All.Order().ToList());
    }

    [McpServerTool(Name = "update_gear", Destructive = true), Description(
        "Change the gear list. action: add (name), retire (name: leaves the list, the workouts keep it, so its distance and sessions stay), " +
        "rename (name, newName: also renames it on every workout and template that used it), limit (name, limitKm: when it is due for replacement; 0 for never, leave it out for the usual) or icon (name, icon: one of get_gear's icons; leave icon out to go back to the guess from the name). " +
        "Name can be part of the item's name. An unclear name changes nothing and returns the gear.")]
    public static async Task<McpGearChange> UpdateGear(
        IUseCase<GetCurrentUserInput, GetCurrentUserOutput> me,
        IUseCase<UpdateUserGearInput, UpdateUserGearOutput> update,
        IUseCase<RenameUserGearInput, RenameUserGearOutput> rename,
        IUseCase<UpdateGearIconInput, UpdateGearIconOutput> icon,
        IUseCase<UpdateGearLimitInput, UpdateGearLimitOutput> limit,
        string action,
        string name,
        [Description("For rename: the new name.")] string? newName = null,
        [Description("For icon: shoe, bike, belt, wrap, watch, swim, weights, racket or other.")] string? iconKind = null,
        [Description("For limit: kilometres until it is due.")] int? limitKm = null,
        CancellationToken ct = default)
    {
        var gear = (await me.Execute(new GetCurrentUserInput(), ct)).User.Gear.ToList();
        var verb = action.Trim().ToLowerInvariant();
        if (verb == "add")
        {
            var added = name.Trim();
            if (added.Length == 0) throw new McpException("Give the gear a name.");
            if (gear.Contains(added, StringComparer.OrdinalIgnoreCase))
                return new McpGearChange(false, $"“{added}” is already in the gear.", gear, []);
            gear.Add(added);
            await update.Execute(new UpdateUserGearInput(gear), ct);
            return new McpGearChange(true, $"Added “{added}”.", gear, []);
        }
        if (verb is not ("retire" or "rename" or "icon" or "limit"))
            throw new McpException("action is add, retire, rename, limit or icon.");

        var matches = gear.Where(g => g.Equals(name.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
        if (matches.Count == 0)
            matches = gear.Where(g => g.Contains(name.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
        if (matches.Count != 1)
            return new McpGearChange(false, matches.Count == 0 ? $"Nothing in the gear is called “{name}”. Nothing changed." : $"“{name}” fits more than one item. Nothing changed.",
                gear, matches.Count == 0 ? gear : matches);

        var item = matches[0];
        switch (verb)
        {
            case "retire":
                gear.Remove(item);
                await update.Execute(new UpdateUserGearInput(gear), ct);
                return new McpGearChange(true, $"Retired “{item}”. Its workouts still carry the name, so its history stays.", gear, []);
            case "rename":
                if (string.IsNullOrWhiteSpace(newName)) throw new McpException("Say the new name.");
                var done = await rename.Execute(new RenameUserGearInput(item, newName), ct);
                return new McpGearChange(true, $"Renamed “{item}” to “{newName.Trim()}” on {done.Workouts} workouts and {done.Templates} templates.",
                    (await me.Execute(new GetCurrentUserInput(), ct)).User.Gear, []);
            case "limit":
                await limit.Execute(new UpdateGearLimitInput(item, limitKm), ct);
                return new McpGearChange(true, limitKm switch
                {
                    null => $"“{item}” goes back to the usual limit of its kind.",
                    0 => $"“{item}” has no distance limit.",
                    _ => $"“{item}” is due after {limitKm} km."
                }, gear, []);
            default:
                await icon.Execute(new UpdateGearIconInput(item, string.IsNullOrWhiteSpace(iconKind) ? null : iconKind.Trim().ToLowerInvariant()), ct);
                return new McpGearChange(true, iconKind is null ? $"“{item}” goes back to the icon guessed from its name." : $"“{item}” now has the {iconKind} icon.", gear, []);
        }
    }

    // ---- shared templates

    [McpServerTool(Name = "import_template", Destructive = false), Description(
        "Import a template a friend shared: pass the contents of the shared .json file (format bloom.template). Their custom exercises are created if you don't have them. " +
        "With preview nothing is saved and you see what would come in.")]
    public static Task<ImportSharedTemplateOutput> ImportTemplate(
        IUseCase<ImportSharedTemplateInput, ImportSharedTemplateOutput> import,
        [Description("The shared template file's JSON text.")] string file,
        bool preview = false,
        CancellationToken ct = default)
    {
        SharedFile? parsed;
        try
        {
            parsed = JsonSerializer.Deserialize<SharedFile>(file, FileJson);
        }
        catch (JsonException)
        {
            parsed = null;
        }
        if (parsed is not { Format: "bloom.template" } || parsed.Name is null || parsed.Exercises is null)
            throw new McpException("That isn't a Bloom template file.");

        return import.Execute(new ImportSharedTemplateInput(
            parsed.Version, parsed.Name, parsed.Exercises,
            (parsed.CatalogExercises ?? []).Select(e => new SharedCatalogExercise(e.Id, e.Name)).ToList(),
            (parsed.CustomExercises ?? []).Select(e => new SharedCustomExercise(e.Id, e.Exercise.Name, e.Exercise.Description ?? "", e.Exercise.Type,
                e.Exercise.TargetMuscles ?? [], e.Exercise.BodyweightShare)).ToList(),
            preview), ct);
    }

    private sealed record SharedFile(string? Format, int Version, string? Name, List<TemplateExerciseInput>? Exercises,
        List<SharedCatalog>? CatalogExercises, List<SharedCustom>? CustomExercises);

    private sealed record SharedCatalog(Guid Id, string Name);

    private sealed record SharedCustom(Guid Id, SharedCustomBody Exercise);

    private sealed record SharedCustomBody(string Name, string? Description, string Type, List<string>? TargetMuscles, decimal? BodyweightShare);

    // ---- imports

    [McpServerTool(Name = "list_imports", ReadOnly = true), Description("The user's import history, newest first: file, when, and what each brought in. Use undo_import to take one back.")]
    public static Task<ListImportBatchesOutput> ListImports(IUseCase<ListImportBatchesInput, ListImportBatchesOutput> list, CancellationToken ct) =>
        list.Execute(new ListImportBatchesInput(), ct);

    // ---- leaderboard

    [McpServerTool(Name = "get_leaderboard", ReadOnly = true), Description(
        "The month's leaderboard among the users who joined it: volume, new records, active days. Usernames and totals only.")]
    public static async Task<McpLeaderboard> Leaderboard(
        IUseCase<GetMonthlyLeaderboardInput, GetMonthlyLeaderboardOutput> leaderboard,
        [Description("The month, 1-12; this month when left out.")] int? month = null,
        [Description("The year; this year when left out.")] int? year = null,
        CancellationToken ct = default)
    {
        var now = DateTime.UtcNow;
        var board = await leaderboard.Execute(new GetMonthlyLeaderboardInput(year ?? now.Year, month ?? now.Month), ct);
        return new McpLeaderboard(board.Year, board.Month,
            board.Entries.Select((e, i) => new McpLeaderboardEntry(i + 1, e.Username, e.IsCurrentUser, e.TotalVolumeKg, e.NewPrs, e.ActiveDays, e.Workouts)).ToList(),
            board.Entries.Any(e => e.IsCurrentUser && e.IsHidden));
    }

    // ---- settings

    /// <summary>The name that turns visibility on the leaderboard on or off (a setting of the user, next to the preferences).</summary>
    private const string LeaderboardVisibility = "showOnLeaderboard";

    private static readonly PropertyInfo[] ChangeableProperties = typeof(PreferenceChanges).GetProperties()
        .Where(p => Scalar(p.PropertyType) is not null)
        .ToArray();

    private static Type? Scalar(Type type)
    {
        var inner = Nullable.GetUnderlyingType(type) ?? type;
        return inner == typeof(bool) || inner == typeof(int) || inner == typeof(IReadOnlyList<string>) || inner.IsEnum ? inner : null;
    }

    private static string Camel(string name) => char.ToLowerInvariant(name[0]) + name[1..];

    [McpServerTool(Name = "get_settings", ReadOnly = true), Description(
        "Bloom's settings as the Settings page has them: modules (…Module), feedback, prompts, logging aids, notifications and privacy, each by name with its value. " +
        "Passwords, tokens and connected sources are not here: they stay in the app.")]
    public static async Task<IReadOnlyDictionary<string, string?>> GetSettings(
        IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput> get, CancellationToken ct)
    {
        var current = await get.Execute(new GetUserPreferencesInput(), ct);
        var all = ChangeableProperties.ToDictionary(p => Camel(p.Name), p => Show(typeof(UserPreferences).GetProperty(p.Name)?.GetValue(current.Preferences)));
        all[LeaderboardVisibility] = Show(current.ShowOnLeaderboard);
        return all.OrderBy(kv => kv.Key, StringComparer.Ordinal).ToDictionary(kv => kv.Key, kv => kv.Value);
    }

    [McpServerTool(Name = "change_setting", Destructive = true, Idempotent = true), Description(
        "Change one setting, as in Settings, and see it as old → new. Names are get_settings'; true/false for switches, a number, or a name for choices; foodCountries takes several, separated by commas (\"en:belgium, en:france\"). " +
        "'Turn off nutrition' is nutritionModule false: the tools of a module that is off disappear, its data stays. An unknown name changes nothing and returns the settings it could mean.")]
    public static async Task<McpSettingChange> ChangeSetting(
        IUseCase<GetUserPreferencesInput, GetUserPreferencesOutput> get,
        IUseCase<UpdateUserPreferencesInput, UpdateUserPreferencesOutput> update,
        [Description("The setting's name from get_settings, for example nutritionModule.")] string setting,
        [Description("The new value.")] string value,
        CancellationToken ct = default)
    {
        var wanted = setting.Trim();
        var current = await get.Execute(new GetUserPreferencesInput(), ct);

        if (wanted.Equals(LeaderboardVisibility, StringComparison.OrdinalIgnoreCase))
        {
            var show = ParseBool(value);
            var after = await update.Execute(new UpdateUserPreferencesInput(new PreferenceChanges(), show), ct);
            return Changed(LeaderboardVisibility, Show(current.ShowOnLeaderboard), Show(after.ShowOnLeaderboard));
        }

        var property = ChangeableProperties.FirstOrDefault(p => p.Name.Equals(wanted, StringComparison.OrdinalIgnoreCase));
        if (property is null)
        {
            var words = wanted.ToLowerInvariant();
            var near = ChangeableProperties.Select(p => Camel(p.Name)).Append(LeaderboardVisibility)
                .Where(n => n.Contains(words, StringComparison.OrdinalIgnoreCase) || (words.Length > 3 && words.Contains(n[..Math.Min(n.Length, 4)], StringComparison.OrdinalIgnoreCase)))
                .Order().Take(10).ToList();
            return new McpSettingChange(false, $"There is no setting called “{setting}”. Nothing changed.", null, null, null, near);
        }

        var kind = Scalar(property.PropertyType)!;
        var changes = new PreferenceChanges();
        property.SetValue(changes, Parse(kind, value));
        var before = typeof(UserPreferences).GetProperty(property.Name)!.GetValue(current.Preferences);
        var result = await update.Execute(new UpdateUserPreferencesInput(changes, null), ct);
        return Changed(Camel(property.Name), Show(before), Show(typeof(UserPreferences).GetProperty(property.Name)!.GetValue(result.Preferences)));
    }

    private static McpSettingChange Changed(string name, string? old, string? now) =>
        new(old != now, old == now ? $"{name} is already {now}." : $"{name}: {old} → {now}.", name, old, now, []);

    private static string? Show(object? value) => value switch
    {
        null => null,
        bool b => b ? "true" : "false",
        IReadOnlyList<string> list => string.Join(", ", list),
        IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
        _ => value.ToString(),
    };

    private static bool ParseBool(string value) => value.Trim().ToLowerInvariant() switch
    {
        "true" or "on" or "yes" or "1" => true,
        "false" or "off" or "no" or "0" => false,
        _ => throw new McpException("That setting is a switch: true or false."),
    };

    private static object Parse(Type kind, string value)
    {
        if (kind == typeof(bool)) return ParseBool(value);
        if (kind == typeof(IReadOnlyList<string>)) return value.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (kind == typeof(int))
            return int.TryParse(value.Trim(), NumberStyles.Integer, CultureInfo.InvariantCulture, out var number)
                ? number : throw new McpException("That setting is a whole number.");
        return Enum.TryParse(kind, value.Trim(), ignoreCase: true, out var parsed) && Enum.IsDefined(kind, parsed!)
            ? parsed! : throw new McpException($"That setting is one of: {string.Join(", ", Enum.GetNames(kind))}.");
    }
}

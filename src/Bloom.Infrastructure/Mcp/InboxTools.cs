using System.ComponentModel;
using Bloom.Application.ActivitySources;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.LoggedWorkouts.Enums;
using ModelContextProtocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>The activity inbox: what connected apps reported, waiting for a decision, and the rules that fill it.</summary>
[McpServerToolType]
public sealed class InboxTools
{
    [McpServerTool(Name = "get_activity_inbox", ReadOnly = true), Description(
        "Activities connected apps (Strava, Google Health, intervals.icu) reported that wait for a decision, newest first, each with the workouts " +
        "logged around the same time (overlaps): it may be one already logged, then merge it instead of accepting it.")]
    public static Task<GetActivityInboxOutput> Inbox(IUseCase<GetActivityInboxInput, GetActivityInboxOutput> inbox, CancellationToken ct) =>
        inbox.Execute(new GetActivityInboxInput(), ct);

    [McpServerTool(Name = "accept_inbox_activity"), Description("Log an inbox activity as a new workout, or as everyday activity (with its route when it has one).")]
    public static Task<AcceptInboxActivityOutput> Accept(
        IUseCase<AcceptInboxActivityInput, AcceptInboxActivityOutput> accept,
        [Description("The activity's id, from get_activity_inbox.")] Guid activityId,
        [Description(McpArguments.KindHelp + " Workout when left out.")] string? kind = null,
        CancellationToken ct = default) =>
        accept.Execute(new AcceptInboxActivityInput(activityId, McpArguments.Kind(kind) ?? WorkoutKind.Workout), ct);

    [McpServerTool(Name = "merge_inbox_activity", Idempotent = true), Description(
        "Say an inbox activity is a workout already logged: no second workout is made. The workout gains the recording " +
        "(time, heart rate, energy) and the route when it has one cardio exercise without a file.")]
    public static async Task<ManageTools.McpDone> Merge(
        IUseCase<MergeInboxActivityInput, MergeInboxActivityOutput> merge,
        [Description("The activity's id, from get_activity_inbox.")] Guid activityId,
        [Description("The logged workout it is, usually one of its overlaps.")] Guid workoutId,
        CancellationToken ct)
    {
        await merge.Execute(new MergeInboxActivityInput(activityId, workoutId), ct);
        return new ManageTools.McpDone("Merged into the workout.");
    }

    [McpServerTool(Name = "dismiss_inbox_activity", Idempotent = true), Description(
        "Leave an inbox activity out. It is remembered, so syncing doesn't bring it back; reopen_inbox_activity undoes it.")]
    public static async Task<ManageTools.McpDone> Dismiss(
        IUseCase<DismissInboxActivityInput, DismissInboxActivityOutput> dismiss,
        [Description("The activity's id, from get_activity_inbox.")] Guid activityId,
        CancellationToken ct)
    {
        await dismiss.Execute(new DismissInboxActivityInput(activityId), ct);
        return new ManageTools.McpDone("Dismissed.");
    }

    [McpServerTool(Name = "reopen_inbox_activity", Idempotent = true), Description("Bring a dismissed activity back into the inbox, waiting for a decision again.")]
    public static async Task<ManageTools.McpDone> Reopen(
        IUseCase<ReopenInboxActivityInput, ReopenInboxActivityOutput> reopen,
        [Description("The activity's id, as dismiss_inbox_activity was given it.")] Guid activityId,
        CancellationToken ct)
    {
        await reopen.Execute(new ReopenInboxActivityInput(activityId), ct);
        return new ManageTools.McpDone("Back in the inbox.");
    }

    [McpServerTool(Name = "set_inbox_rules", Destructive = true, Idempotent = true), Description(
        "What happens to the workouts a connected app reports. Inbox: every one waits for a decision. Auto: those matching the rules " +
        "are logged at once, the rest wait. Off: they aren't fetched. In Inbox and Auto, everyday rules go first: short rides or walks become everyday activity, which never counts as a workout. The app must be connected in Bloom.")]
    public static async Task<ManageTools.McpDone> SetRules(
        IUseCase<SetSourceInboxRulesInput, SetSourceInboxRulesOutput> rules,
        [Description("strava, google-health or intervals-icu.")] string source,
        [Description("Inbox, Auto or Off.")] string mode,
        [Description("With Auto: shorter workouts wait in the inbox (0 to 600 minutes).")] int minMinutes = 0,
        [Description("With Auto: the kinds logged at once (running, cycling, walking, swimming, strength, other); left out means all.")] IReadOnlyList<string>? categories = null,
        [Description("Per kind of activity (category), up to how many minutes (maxMinutes, 1 to 600) it is logged as everyday by itself; one per kind. Left out keeps the rules, an empty list clears them.")] IReadOnlyList<EverydayRuleData>? everydayRules = null,
        CancellationToken ct = default)
    {
        var name = SourceTools.Source(source);
        if (!Enum.TryParse<InboxMode>(mode, ignoreCase: true, out var parsed) || !Enum.IsDefined(parsed))
            throw new McpException("The mode is Inbox, Auto or Off.");
        await rules.Execute(new SetSourceInboxRulesInput(name, parsed, minMinutes, categories ?? [], everydayRules), ct);
        return new ManageTools.McpDone($"{name}: {parsed}.");
    }
}

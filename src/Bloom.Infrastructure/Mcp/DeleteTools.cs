using System.ComponentModel;
using Bloom.Application.Body;
using Bloom.Application.Contracts.Ports;
using Bloom.Application.LoggedWorkouts;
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
                    ?? throw new ModelContextProtocol.McpException($"There is no weigh-in on {date}.");
                return string.Create(System.Globalization.CultureInfo.InvariantCulture, $"{entry.WeightKg:0.##} kg on {date}");
            },
            () => delete.Execute(new DeleteBodyMeasurementInput(day), ct), ct);
    }
}

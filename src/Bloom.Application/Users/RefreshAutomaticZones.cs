using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Users;

/// <summary>
/// Keeps automatic heart-rate zones current: users who never set zones get automatic ones, and automatic zones follow a
/// new confirmed max or a changed resting heart rate. Activities are then recounted by <see cref="Routes.RecalculateZoneTimes"/>
/// (the zones' fingerprint changed).
/// <list type="bullet">
/// <item>Leaves zones the user set by hand alone.</item>
/// <item>Honours the module: users with Cardio &amp; routes off are skipped (no background work, nothing deleted).</item>
/// <item>Idempotent: zones are only saved when they differ.</item>
/// </list>
/// </summary>
public sealed class RefreshAutomaticZones(IUnitOfWork uow, TimeProvider time, ILogger<RefreshAutomaticZones> logger) : IScheduledJob
{
    public const string JobName = "automatic-zones";
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(15);

    public string Name => JobName;

    public DateTimeOffset? NextRunAfter(DateTimeOffset after) => after + Interval;

    public async Task Run(CancellationToken ct)
    {
        var changed = await Process(ct);
        if (changed > 0) logger.LogInformation("Updated automatic heart-rate zones for {Count} users", changed);
    }

    /// <summary>Updates every eligible user's automatic zones; returns how many changed.</summary>
    public async Task<int> Process(CancellationToken ct)
    {
        var users = uow.Repo<IUserRepository>();
        var today = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        var changed = 0;
        foreach (var user in await users.WithCardioModuleOn(ct))
        {
            ct.ThrowIfCancellationRequested();
            if (user.HeartRateZones is { Method: not HeartRateZoneMethod.Automatic }) continue;

            var zones = (await AutomaticZones.Figures(uow, user, today, ct)).Zones();
            if (zones.SameAs(user.HeartRateZones)) continue;
            // The list is read-only (untracked): change the user as loaded for writing, or saving it inserts a second one.
            var tracked = await users.ById(user.Id);
            if (!tracked.HasValue) continue;
            tracked.Value.SetHeartRateZones(zones);
            await users.Save(tracked.Value);
            changed++;
        }
        if (changed > 0) await uow.Do(ct);
        return changed;
    }
}

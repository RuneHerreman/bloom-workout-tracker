using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Health;
using Bloom.Domain.Routes;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Users;

public sealed record GetHeartRateZonesInput;

/// <summary>A set of zones as the API shows them: the method and figures, and the upper bpm of zones 1 to 4.</summary>
public sealed record HeartRateZonesData(HeartRateZoneMethod Method, int? MaxHr, int? RestingHr, int? Lthr, int[] UpperBounds)
{
    public static HeartRateZonesData? From(HeartRateZones? z) =>
        z is null ? null : new HeartRateZonesData(z.Method, z.MaxHr, z.RestingHr, z.Lthr, z.UpperBounds);
}

/// <summary>What the data suggests for the form: the highest heart rate in any activity, and the typical resting HR of the last 60 days.</summary>
public sealed record HeartRateSuggestion(int? MaxHr, int? RestingHr);

/// <param name="Zones">Null while the user hasn't set zones.</param>
public sealed record GetHeartRateZonesOutput(HeartRateZonesData? Zones, HeartRateSuggestion Suggestion);

public class GetHeartRateZones(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    TimeProvider time
) : IUseCase<GetHeartRateZonesInput, GetHeartRateZonesOutput>
{
    /// <summary>Resting heart rate is the median of the daily readings over this many days.</summary>
    public const int RestingWindowDays = 60;

    public async Task<GetHeartRateZonesOutput> Execute(GetHeartRateZonesInput input, CancellationToken ct = default)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");

        var maxHr = await uow.Repo<IActivityRouteRepository>().HighestHeartRate(currentUser.UserId, ct);

        var today = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        var readings = (await uow.Repo<IHeartMetricsRepository>().ForUser(currentUser.UserId, today.AddDays(-RestingWindowDays), today, ct))
            .Where(h => h.RestingHr is > 0)
            .Select(h => h.RestingHr!.Value)
            .Order()
            .ToList();
        int? resting = readings.Count == 0 ? null : readings[readings.Count / 2];

        return new GetHeartRateZonesOutput(HeartRateZonesData.From(user.Value.HeartRateZones), new HeartRateSuggestion(maxHr, resting));
    }
}

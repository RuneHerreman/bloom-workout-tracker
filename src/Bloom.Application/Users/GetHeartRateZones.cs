using Bloom.Application.Contracts.Ports;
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

/// <summary>
/// The zones Bloom works out by itself, and where the figures came from: <see cref="MaxHrOn"/> is the activity that set
/// the max (null when it's estimated from age); <see cref="RestingHr"/> is the typical resting heart rate of the last
/// 60 days, when known.
/// </summary>
public sealed record AutomaticZonesData(int MaxHr, MaxHrSource MaxHrSource, DateOnly? MaxHrOn, int? RestingHr, int[] UpperBounds)
{
    public static AutomaticZonesData From(AutomaticHeartRate a) => new(a.MaxHr, a.Source, a.MaxHrOn, a.RestingHr, a.Zones().UpperBounds);
}

/// <param name="Zones">The zones in use; null only until automatic zones are first worked out.</param>
/// <param name="Automatic">What automatic zones are (or would be) right now, to show and to prefill a manual method.</param>
public sealed record GetHeartRateZonesOutput(HeartRateZonesData? Zones, AutomaticZonesData Automatic);

public class GetHeartRateZones(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    TimeProvider time
) : IUseCase<GetHeartRateZonesInput, GetHeartRateZonesOutput>
{
    public async Task<GetHeartRateZonesOutput> Execute(GetHeartRateZonesInput input, CancellationToken ct = default)
    {
        var user = await uow.Repo<IUserRepository>().ById(currentUser.UserId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");

        var today = DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime);
        var automatic = await AutomaticZones.Figures(uow, user.Value, today, ct);
        return new GetHeartRateZonesOutput(HeartRateZonesData.From(user.Value.HeartRateZones), AutomaticZonesData.From(automatic));
    }
}

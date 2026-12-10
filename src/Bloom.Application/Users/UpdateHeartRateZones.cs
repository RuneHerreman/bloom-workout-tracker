using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Domain.Users.ValueObjects;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Users;

/// <param name="UpperBounds">The upper bpm of zones 1 to 4 when the user edited them; null calculates them from the method.</param>
/// <remarks>With <see cref="HeartRateZoneMethod.Automatic"/> the figures are ignored: Bloom works them out.</remarks>
public sealed record UpdateHeartRateZonesInput(HeartRateZoneMethod Method, int? MaxHr, int? RestingHr, int? Lthr, int[]? UpperBounds);

public sealed record UpdateHeartRateZonesOutput(HeartRateZonesData Zones);

/// <summary>
/// Saves the user's zones. Activities are recounted by <see cref="Routes.RecalculateZoneTimes"/>, which sees the new
/// zones' fingerprint differ from what each route was counted with.
/// </summary>
public class UpdateHeartRateZones(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    TimeProvider time,
    ILogger<UpdateHeartRateZones> logger
) : IUseCase<UpdateHeartRateZonesInput, UpdateHeartRateZonesOutput>
{
    public async Task<UpdateHeartRateZonesOutput> Execute(UpdateHeartRateZonesInput input, CancellationToken ct = default)
    {
        var repo = uow.Repo<IUserRepository>();
        var user = await repo.ById(currentUser.UserId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {currentUser.UserId.Value}");

        HeartRateZones zones;
        try
        {
            // Automatic takes no figures from the request: Bloom works them out, now and as new data comes in.
            zones = input.Method == HeartRateZoneMethod.Automatic
                ? (await AutomaticZones.Figures(uow, user.Value, DateOnly.FromDateTime(time.GetUtcNow().UtcDateTime), ct)).Zones()
                : HeartRateZones.Create(input.Method, input.MaxHr, input.RestingHr, input.Lthr, input.UpperBounds);
        }
        catch (ArgumentException ex)
        {
            throw new BloomGeneralException(ex.Message);
        }

        user.Value.SetHeartRateZones(zones);
        await repo.Save(user.Value);
        await uow.Do(ct);

        logger.LogInformation("Heart-rate zones set | Id: {UserId} Method: {Method}", currentUser.UserId, input.Method);
        return new UpdateHeartRateZonesOutput(HeartRateZonesData.From(zones)!);
    }
}

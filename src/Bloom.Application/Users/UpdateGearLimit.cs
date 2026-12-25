using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.Users;

/// <param name="Km">Kilometres until it's due, 0 for never, or null to go back to the usual limit of its kind.</param>
public sealed record UpdateGearLimitInput(string Name, int? Km);

public sealed record UpdateGearLimitOutput;

/// <summary>Sets after how many kilometres one of the user's gear items is due for replacement.</summary>
public class UpdateGearLimit(
    IUnitOfWork uow,
    ICurrentUser currentUser,
    ILogger<UpdateGearLimit> logger
) : IUseCase<UpdateGearLimitInput, UpdateGearLimitOutput>
{
    public async Task<UpdateGearLimitOutput> Execute(UpdateGearLimitInput input, CancellationToken ct = default)
    {
        var userId = currentUser.UserId;
        if (input.Km is < 0 or > User.MaxGearLimitKm)
            throw new BloomGeneralException($"A distance limit is between 0 and {User.MaxGearLimitKm} km.");

        var userRepo = uow.Repo<IUserRepository>();
        var user = await userRepo.ById(userId);
        if (!user.HasValue)
            throw new UserNotFoundException($"User not found | Id: {userId.Value}");

        if (!user.Value.SetGearLimit(input.Name, input.Km))
            throw new BloomGeneralException($"“{input.Name}” isn't in your gear.");

        await userRepo.Save(user.Value);
        await uow.Do(ct);
        logger.LogInformation("Gear limit updated | Id: {UserId}", userId);
        return new UpdateGearLimitOutput();
    }
}

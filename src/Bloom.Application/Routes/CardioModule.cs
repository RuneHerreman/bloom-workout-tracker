using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Users;
using Bloom.Shared.Exceptions;

namespace Bloom.Application.Routes;

/// <summary>Track files belong to Cardio &amp; routes: with that off nothing is read from them.</summary>
internal static class CardioModule
{
    public static async Task EnsureOn(IUnitOfWork uow, UserId userId)
    {
        var user = await uow.Repo<IUserRepository>().ById(userId);
        if (!user.HasValue || !user.Value.Preferences.CardioModule)
            throw new CardioModuleOffException("Cardio & routes is switched off in your settings.");
    }
}

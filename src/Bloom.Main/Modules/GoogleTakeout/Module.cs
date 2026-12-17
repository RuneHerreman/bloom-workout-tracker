using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.GoogleTakeout;

namespace Bloom.Main.Modules.GoogleTakeout;

public static class GoogleTakeoutModule
{
    public static IServiceCollection AddGoogleTakeoutModule(this IServiceCollection services) =>
        services.AddSingleton<IHealthArchive, GoogleTakeoutArchive>();
}

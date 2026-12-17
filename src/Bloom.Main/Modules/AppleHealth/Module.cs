using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.AppleHealth;

namespace Bloom.Main.Modules.AppleHealth;

public static class AppleHealthModule
{
    public static IServiceCollection AddAppleHealthModule(this IServiceCollection services) =>
        services.AddSingleton<IHealthArchive, AppleHealthArchive>();
}

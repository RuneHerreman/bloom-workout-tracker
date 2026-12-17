using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.OpenMeteo;
using Microsoft.Extensions.Options;

namespace Bloom.Main.Modules.OpenMeteo;

public static class Module
{
    public static IServiceCollection AddOpenMeteoModule(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<OpenMeteoOptions>(configuration.GetSection(OpenMeteoOptions.SectionName));

        services.AddHttpClient<IWeatherProvider, OpenMeteoClient>((sp, http) =>
        {
            var options = sp.GetRequiredService<IOptions<OpenMeteoOptions>>().Value;
            http.Timeout = TimeSpan.FromSeconds(Math.Clamp(options.TimeoutSeconds, 1, 30));
            http.DefaultRequestHeaders.UserAgent.ParseAdd("Bloom");
        });

        return services;
    }
}

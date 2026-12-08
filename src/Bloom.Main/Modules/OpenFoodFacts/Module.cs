using Bloom.Infrastructure.OpenFoodFacts;
using Microsoft.Extensions.Options;

namespace Bloom.Main.Modules.OpenFoodFacts;

public static class Module
{
    public static IServiceCollection AddOpenFoodFactsModule(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<OpenFoodFactsOptions>(configuration.GetSection(OpenFoodFactsOptions.SectionName));

        services.AddHttpClient<OpenFoodFactsClient>((sp, http) =>
        {
            var options = sp.GetRequiredService<IOptions<OpenFoodFactsOptions>>().Value;
            http.Timeout = TimeSpan.FromSeconds(Math.Clamp(options.TimeoutSeconds, 1, 30));
            http.DefaultRequestHeaders.UserAgent.ParseAdd(options.UserAgent);
        });

        return services;
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Strava;
using Bloom.Infrastructure.Webhooks;

namespace Bloom.Main.Modules.Strava;

public static class Module
{
    public static IServiceCollection AddStravaModule(
        this IServiceCollection services,
        IConfiguration configuration
    )
    {
        services.Configure<StravaOptions>(configuration.GetSection(StravaOptions.SectionName));

        // One connector among the activity sources: the use cases find it by its name.
        services.AddHttpClient<StravaActivitySource>();
        services.AddTransient<IActivitySource>(sp => sp.GetRequiredService<StravaActivitySource>());

        // Webhooks: always wire the inbox and state (the endpoint and the adapter use them); only subscribe at Strava,
        // and demand the public URL and verify token, when the feature is switched on.
        services.AddSingleton<StravaWebhookState>();
        services.AddSingleton<StravaEventInbox>();

        services.AddOptions<WebhookOptions>().Bind(configuration.GetSection(WebhookOptions.SectionName));

        var stravaOptions = configuration.GetSection(StravaOptions.SectionName).Get<StravaOptions>() ?? new StravaOptions();
        if (stravaOptions.WebhooksEnabled)
        {
            services.AddOptions<WebhookOptions>()
                .Validate(WebhookOptions.IsValid,
                    $"{WebhookOptions.SectionName}:PublicBaseUrl must be the public https base URL (no path) when Strava webhooks are enabled.")
                .ValidateOnStart();
            services.AddOptions<StravaOptions>()
                .Validate(o => !string.IsNullOrWhiteSpace(o.WebhookVerifyToken),
                    $"{StravaOptions.SectionName}:WebhookVerifyToken is required when Strava webhooks are enabled.")
                .ValidateOnStart();

            services.AddHttpClient<StravaWebhookRegistrationService>();
            services.AddHostedService(sp => sp.GetRequiredService<StravaWebhookRegistrationService>());
            services.AddSingleton<StravaEventProcessor>();
            services.AddHostedService(sp => sp.GetRequiredService<StravaEventProcessor>());
        }

        return services;
    }
}

using Bloom.Application.Contracts.Ports;
using Bloom.Application.HealthSources;
using Bloom.Infrastructure.GoogleHealth;
using Bloom.Infrastructure.Webhooks;

namespace Bloom.Main.Modules.GoogleHealth;

public static class Module
{
    public static IServiceCollection AddGoogleHealthModule(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<GoogleHealthOptions>(configuration.GetSection(GoogleHealthOptions.SectionName));
        services.TryAddTimeProvider();

        // One instance caches the project's access token across requests.
        services.AddHttpClient(nameof(GoogleServiceAccountToken));
        services.AddSingleton(sp => new GoogleServiceAccountToken(
            sp.GetRequiredService<IHttpClientFactory>().CreateClient(nameof(GoogleServiceAccountToken)),
            sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<GoogleHealthOptions>>(),
            sp.GetRequiredService<TimeProvider>()));
        services.AddHttpClient<GoogleHealthApiClient>();
        services.AddTransient<IHealthDataSource>(sp => sp.GetRequiredService<GoogleHealthApiClient>());
        services.AddTransient<IGoogleExerciseReader>(sp => sp.GetRequiredService<GoogleHealthApiClient>());
        services.AddScoped<SubstituteHeartRate>();
        // One connector among the activity sources: its workouts go through the same importer, rules and inbox as Strava's.
        services.AddTransient<GoogleHealthActivitySource>();
        services.AddTransient<IActivitySource>(sp => sp.GetRequiredService<GoogleHealthActivitySource>());
        services.AddScoped<HealthDataImporter>();

        // The inbox carries webhook notifications and the first-import backfill.
        services.AddSingleton<GoogleHealthNotificationInbox>();
        services.AddSingleton<IHealthChangeInbox>(sp => sp.GetRequiredService<GoogleHealthNotificationInbox>());

        var options = configuration.GetSection(GoogleHealthOptions.SectionName).Get<GoogleHealthOptions>() ?? new GoogleHealthOptions();
        if (options.IsConfigured && options.DailySyncEnabled)
            services.AddHostedService<GoogleHealthDailySync>();

        if (options.IsConfigured)
            services.AddHostedService<GoogleHealthNotificationProcessor>();

        if (options.WebhooksEnabled)
        {
            services.AddOptions<WebhookOptions>()
                .Validate(WebhookOptions.IsValid,
                    $"{WebhookOptions.SectionName}:PublicBaseUrl must be the public https base URL (no path) when Google Health webhooks are enabled.")
                .ValidateOnStart();
            services.AddOptions<GoogleHealthOptions>()
                .Validate(o => o.IsConfigured && !string.IsNullOrWhiteSpace(o.ProjectNumber) && o.WebhookSecret.Length >= 16
                               && File.Exists(o.ServiceAccountKeyPath),
                    $"{GoogleHealthOptions.SectionName}: webhooks need ClientId, ProjectNumber, a WebhookSecret of 16+ characters and an existing ServiceAccountKeyPath.")
                .ValidateOnStart();

            services.AddHttpClient<GoogleHealthWebhookRegistrationService>();
            services.AddHostedService(sp => sp.GetRequiredService<GoogleHealthWebhookRegistrationService>());
        }

        return services;
    }

    private static void TryAddTimeProvider(this IServiceCollection services)
    {
        if (services.All(d => d.ServiceType != typeof(TimeProvider)))
            services.AddSingleton(TimeProvider.System);
    }
}

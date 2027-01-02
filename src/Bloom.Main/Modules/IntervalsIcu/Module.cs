using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.IntervalsIcu;

namespace Bloom.Main.Modules.IntervalsIcu;

public static class Module
{
    public static IServiceCollection AddIntervalsIcuModule(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<IntervalsIcuOptions>(configuration.GetSection(IntervalsIcuOptions.SectionName));
        // It sits behind Cloudflare, which turns away requests that don't say what they are.
        static void NameBloom(HttpClient client) => client.DefaultRequestHeaders.UserAgent.ParseAdd("Bloom/1.0");
        services.AddHttpClient<IntervalsIcuActivitySource>(NameBloom);
        services.AddHttpClient<IPlannedWorkoutPublisher, IntervalsIcuWorkoutPublisher>(NameBloom);
        services.AddTransient<IActivitySource>(sp => sp.GetRequiredService<IntervalsIcuActivitySource>());
        return services;
    }
}

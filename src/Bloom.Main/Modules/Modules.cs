using Bloom.Main.Modules.AppleHealth;
using Bloom.Main.Modules.Application;
using Bloom.Main.Modules.Auth;
using Bloom.Main.Modules.Emailing;
using Bloom.Main.Modules.GenericFoods;
using Bloom.Main.Modules.GoogleHealth;
using Bloom.Main.Modules.GoogleTakeout;
using Bloom.Main.Modules.IntervalsIcu;
using Bloom.Main.Modules.MealText;
using Bloom.Main.Modules.OpenFoodFacts;
using Bloom.Main.Modules.OpenMeteo;
using Bloom.Main.Modules.Persistence.EntityFramework;
using Bloom.Main.Modules.Strava;
using Bloom.Main.Modules.WebApi;

namespace Bloom.Main.Modules;

public static class Modules
{
    public static IServiceCollection AddModules(
        this IServiceCollection services,
        IConfiguration configuration
    )
    {
        return services
            .AddMemoryCache()
            .AddApplicationModule(configuration)
            .AddAuthModule(configuration)
            .AddEFCoreModule(configuration)
            .AddEmailModule(configuration)
            .AddStravaModule(configuration)
            .AddGoogleHealthModule(configuration)
            .AddIntervalsIcuModule(configuration)
            .AddAppleHealthModule()
            .AddGoogleTakeoutModule()
            .AddOpenFoodFactsModule(configuration)
            .AddOpenMeteoModule(configuration)
            .AddGenericFoodsModule(configuration)
            .AddMealTextModule()
            .AddWebApiModule(configuration);
    }

    public static async Task<WebApplication> UseModules(this WebApplication app)
    {
        return await app.UseWebApiModule();
    }
}

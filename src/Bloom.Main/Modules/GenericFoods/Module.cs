using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.GenericFoods;
using Bloom.Infrastructure.MealIdeas;
using Bloom.Infrastructure.OpenFoodFacts;
using Microsoft.Extensions.Caching.Memory;

namespace Bloom.Main.Modules.GenericFoods;

public static class Module
{
    public const string ImportCommand = "import-generic-foods";
    public const string ImportIdeasCommand = "import-meal-ideas";

    /// <summary>Generic foods (USDA) next to Open Food Facts behind one <see cref="IFoodDatabase"/>. Needs the Open Food Facts module.</summary>
    public static IServiceCollection AddGenericFoodsModule(this IServiceCollection services, IConfiguration configuration)
    {
        // Seed data: the USDA downloads are fetched and imported in the background when they're not all there.
        services.Configure<GenericFoodSeedOptions>(configuration.GetSection(GenericFoodSeedOptions.SectionName));
        services.AddHttpClient(GenericFoodSeeder.HttpClientName, c => c.Timeout = TimeSpan.FromMinutes(10));
        services.AddHostedService<GenericFoodSeeder>();

        services.AddScoped<GenericFoodDatabase>();
        services.AddSingleton<IFoodWords, FoodWords>();
        services.AddScoped<IGenericFoods>(sp => sp.GetRequiredService<GenericFoodDatabase>());
        services.AddScoped<GenericFoodImporter>();
        services.AddScoped<MealIdeaImporter>();
        services.AddScoped<IMealIdeas, StoredMealIdeas>();
        services.AddScoped<IFoodDatabase>(sp => new CombinedFoodDatabase(
            sp.GetRequiredService<GenericFoodDatabase>(),
            new CachedFoodDatabase(sp.GetRequiredService<OpenFoodFactsClient>(), sp.GetRequiredService<IMemoryCache>()),
            sp.GetRequiredService<ILogger<CombinedFoodDatabase>>()));
        return services;
    }

    /// <summary>
    /// `dotnet Bloom.Main.dll import-generic-foods &lt;fdc.zip|fdc.json&gt;...`: loads USDA FoodData Central downloads
    /// (Foundation Foods, SR Legacy) into the generic foods table, after the migrations ran, and exits.
    /// </summary>
    public static async Task<int> ImportGenericFoods(this WebApplication app, IReadOnlyList<string> paths)
    {
        if (paths.Count == 0 || paths.Any(p => !File.Exists(p)))
        {
            await Console.Error.WriteLineAsync(
                $"Usage: {ImportCommand} <file>... with the FoodData Central JSON downloads (zip or json) from https://fdc.nal.usda.gov/download-datasets");
            return 1;
        }
        using var scope = app.Services.CreateScope();
        var count = await scope.ServiceProvider.GetRequiredService<GenericFoodImporter>().ImportFdc(paths);
        Console.WriteLine($"Imported {count} generic foods.");
        return 0;
    }

    /// <summary>`dotnet Bloom.Main.dll import-meal-ideas &lt;DR1IFF.xpt&gt; &lt;fndds.zip|json&gt;`: rebuilds the meal ideas and exits.</summary>
    public static async Task<int> ImportMealIdeas(this WebApplication app, IReadOnlyList<string> paths)
    {
        if (paths.Count != 2 || paths.Any(p => !File.Exists(p)))
        {
            await Console.Error.WriteLineAsync(
                $"Usage: {ImportIdeasCommand} <DR1IFF.xpt from https://wwwn.cdc.gov/nchs/nhanes> <FNDDS survey foods JSON/zip from https://fdc.nal.usda.gov/download-datasets>");
            return 1;
        }
        using var scope = app.Services.CreateScope();
        var count = await scope.ServiceProvider.GetRequiredService<MealIdeaImporter>().Import(paths[0], paths[1]);
        Console.WriteLine($"Imported {count} meal ideas.");
        return 0;
    }
}

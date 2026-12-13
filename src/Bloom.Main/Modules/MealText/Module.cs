using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.MealText;

namespace Bloom.Main.Modules.MealText;

public static class Module
{
    public static IServiceCollection AddMealTextModule(this IServiceCollection services) =>
        services.AddSingleton<IMealTextParser, RuleBasedMealTextParser>();
}

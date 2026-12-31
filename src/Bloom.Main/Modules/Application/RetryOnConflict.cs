using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Persistence.EntityFramework;
using Bloom.Infrastructure.Persistence.EntityFramework.Configuration;

namespace Bloom.Main.Modules.Application;

/// <summary>Registers a use case that runs again when someone else saved the same row in between (see <see cref="RetryOnConflictUseCase{TInput, TOutput}"/> for which may).</summary>
internal static class RetryOnConflict
{
    public static IServiceCollection AddRetried<TInput, TOutput, TUseCase>(this IServiceCollection services)
        where TUseCase : class, IUseCase<TInput, TOutput> =>
        services.AddScoped<IUseCase<TInput, TOutput>>(sp => new RetryOnConflictUseCase<TInput, TOutput>(
            ActivatorUtilities.CreateInstance<TUseCase>(sp), sp.GetRequiredService<DomainDbContext>()));

    public static IServiceCollection AddRetried<TInput, TUseCase>(this IServiceCollection services)
        where TUseCase : class, IUseCase<TInput> =>
        services.AddScoped<IUseCase<TInput>>(sp => new RetryOnConflictUseCase<TInput>(
            ActivatorUtilities.CreateInstance<TUseCase>(sp), sp.GetRequiredService<DomainDbContext>()));
}

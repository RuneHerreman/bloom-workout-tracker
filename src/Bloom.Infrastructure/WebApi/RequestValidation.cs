using Microsoft.Extensions.DependencyInjection;

namespace Bloom.Infrastructure.WebApi;

public static class RequestValidation
{
    /// <summary>
    /// Turns on DataAnnotations validation of endpoint parameters and bodies ([Range], [MaxLength], ...).
    /// It must be called from this assembly: the .NET 10 validation source generator only discovers
    /// endpoints mapped in the same compilation as the AddValidation() call (Routes.cs lives here).
    /// Covered by IntegrationTests.ApiValidationTests.
    /// </summary>
    public static IServiceCollection AddRequestValidation(this IServiceCollection services) =>
        services.AddValidation();
}

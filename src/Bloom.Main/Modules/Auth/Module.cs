using Bloom.Application.Contracts.Ports;
using Bloom.Application.Users;
using Bloom.Infrastructure.Auth;
using Bloom.Infrastructure.Links;
using Bloom.Shared.Exceptions;

namespace Bloom.Main.Modules.Auth;

public static class AuthModule
{
    public const string ResetPasswordCommand = "reset-password";

    public static IServiceCollection AddAuthModule(
        this IServiceCollection services,
        IConfiguration configuration
    )
    {
        services.AddOptions<JwtOptions>()
            .Bind(configuration.GetSection(JwtOptions.SectionName))
            .Validate(o => !string.IsNullOrWhiteSpace(o.Issuer), "Jwt:Issuer must be configured.")
            .Validate(o => !string.IsNullOrWhiteSpace(o.Audience), "Jwt:Audience must be configured.")
            .Validate(o => o.Key.Length >= 32, "Jwt:Key must be at least 32 characters.")
            .Validate(o => !o.Key.StartsWith("__", StringComparison.Ordinal), "Jwt:Key still holds the appsettings placeholder; set it via the Jwt__Key environment variable.")
            .ValidateOnStart();

        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<IPasswordHasher, BcryptPasswordHasher>();
        services.AddSingleton<ITokenIssuer, JwtTokenIssuer>();
        services.AddSingleton<IAccessTokenSecrets, Sha256AccessTokenSecrets>();
        services.AddScoped<ICurrentUser, HttpContextCurrentUser>();

        services.AddSingleton<IPasswordResetSecrets, PasswordResetSecrets>();
        services.AddSingleton<IAttemptLimit, InMemoryAttemptLimit>();
        services.AddSingleton<IRegistrationSettings, RegistrationSettings>();
        services.AddSingleton<PasswordResetInbox>();
        services.AddSingleton<IPasswordResetInbox>(sp => sp.GetRequiredService<PasswordResetInbox>());
        services.AddHostedService<PasswordResetProcessor>();

        return services;
    }

    /// <summary>
    /// `dotnet Bloom.Main.dll reset-password &lt;email&gt;`: prints a reset link, for whoever runs this Bloom to hand
    /// out when it can't send email, and exits.
    /// </summary>
    public static async Task<int> PrintPasswordResetLink(this WebApplication app, IReadOnlyList<string> args)
    {
        if (args is not [var email])
        {
            await Console.Error.WriteLineAsync($"Usage: {ResetPasswordCommand} <email address of the account>");
            return 1;
        }

        using var scope = app.Services.CreateScope();
        try
        {
            var useCase = scope.ServiceProvider.GetRequiredService<IUseCase<CreatePasswordResetInput, CreatePasswordResetOutput>>();
            var reset = await useCase.Execute(new CreatePasswordResetInput(email));
            var link = scope.ServiceProvider.GetRequiredService<IAppLinks>().PasswordReset(reset.Secret);

            Console.WriteLine($"Link to choose a new password for {reset.Email} (works once, for an hour):");
            Console.WriteLine(link ?? $"<where you open Bloom>{AppLinks.PasswordResetPath(reset.Secret)}");
            return 0;
        }
        catch (Exception ex) when (ex is UserNotFoundException or ArgumentException)
        {
            await Console.Error.WriteLineAsync(ex.Message);
            return 1;
        }
    }
}

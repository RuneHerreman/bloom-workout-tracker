using Bloom.Application.Contracts.Ports;
using Bloom.Infrastructure.Emailing;
using Bloom.Infrastructure.Scheduling;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace Bloom.Main.Modules.Emailing;

public static class Module
{
    public static IServiceCollection AddEmailModule(this IServiceCollection services, IConfiguration configuration)
    {
        services.Configure<EmailOptions>(configuration.GetSection(EmailOptions.SectionName));
        services.AddSingleton<IEmailSender, SmtpEmailSender>();

        // Scheduled work: any scoped IScheduledJob registered anywhere is picked up by this host.
        services.TryAddSingleton(TimeProvider.System);
        services.AddHostedService<ScheduledJobHost>();

        return services;
    }
}

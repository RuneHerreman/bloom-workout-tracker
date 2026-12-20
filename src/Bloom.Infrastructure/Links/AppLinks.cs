using System.Globalization;
using Bloom.Application.Contracts.Ports;
using Microsoft.Extensions.Options;

namespace Bloom.Infrastructure.Links;

public sealed class AppLinks(IOptions<AppOptions> options) : IAppLinks
{
    public bool IsConfigured => options.Value.IsConfigured;

    public string? YearInReview(int year) =>
        IsConfigured ? $"{options.Value.BaseUrl.TrimEnd('/')}/year/{year.ToString(CultureInfo.InvariantCulture)}" : null;

    public string? PasswordReset(string secret) => IsConfigured ? options.Value.BaseUrl.TrimEnd('/') + PasswordResetPath(secret) : null;

    public static string PasswordResetPath(string secret) => $"/reset-password#{secret}";

    public string? ConnectedApps() => IsConfigured ? $"{options.Value.BaseUrl.TrimEnd('/')}/profile/apps" : null;

    public string? WeeklyReview() => IsConfigured ? $"{options.Value.BaseUrl.TrimEnd('/')}/review/week" : null;

    public string? Unsubscribe(string token) => IsConfigured ? $"{options.Value.BaseUrl.TrimEnd('/')}/unsubscribe#{token}" : null;

    public string? Food() => IsConfigured ? $"{options.Value.BaseUrl.TrimEnd('/')}/food" : null;
}

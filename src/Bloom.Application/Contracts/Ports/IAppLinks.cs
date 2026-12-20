namespace Bloom.Application.Contracts.Ports;

/// <summary>Builds links to Bloom's own pages for use outside the app (emails). Needs the instance's public address.</summary>
public interface IAppLinks
{
    /// <summary>Whether the host told Bloom where it is reachable. Without it no honest link can be made.</summary>
    bool IsConfigured { get; }

    /// <summary>Absolute link to the year-in-review page, or null when <see cref="IsConfigured"/> is false.</summary>
    string? YearInReview(int year);

    /// <summary>
    /// Absolute link to choose a new password, or null when <see cref="IsConfigured"/> is false. The secret is in the
    /// fragment, which browsers don't send, so it ends up in no server's log.
    /// </summary>
    string? PasswordReset(string secret);

    /// <summary>Absolute link to the food log, or null when <see cref="IsConfigured"/> is false.</summary>
    string? Food();

    /// <summary>Absolute link to Profile → Connected apps, or null when <see cref="IsConfigured"/> is false.</summary>
    string? ConnectedApps();

    /// <summary>Absolute link to the weekly review page, or null when <see cref="IsConfigured"/> is false.</summary>
    string? WeeklyReview();

    /// <summary>
    /// Absolute link to switch a recap email off without signing in, or null when <see cref="IsConfigured"/> is false.
    /// The token is in the fragment, so it ends up in no server's log.
    /// </summary>
    string? Unsubscribe(string token);
}

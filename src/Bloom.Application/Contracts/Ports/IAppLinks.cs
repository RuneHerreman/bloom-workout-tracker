namespace Bloom.Application.Contracts.Ports;

/// <summary>Builds links to Bloom's own pages for use outside the app (emails). Needs the instance's public address.</summary>
public interface IAppLinks
{
    /// <summary>Whether the host told Bloom where it is reachable. Without it no honest link can be made.</summary>
    bool IsConfigured { get; }

    /// <summary>Absolute link to the year-in-review page, or null when <see cref="IsConfigured"/> is false.</summary>
    string? YearInReview(int year);

    /// <summary>Absolute link to the food log, or null when <see cref="IsConfigured"/> is false.</summary>
    string? Food();
}

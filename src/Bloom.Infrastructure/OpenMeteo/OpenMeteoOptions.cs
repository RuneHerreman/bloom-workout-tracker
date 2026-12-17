namespace Bloom.Infrastructure.OpenMeteo;

public sealed class OpenMeteoOptions
{
    public const string SectionName = "OpenMeteo";

    /// <summary>Off: no request ever leaves the server, and activities get no weather.</summary>
    public bool Enabled { get; set; } = true;
    /// <summary>Recent hours (the archive lags some days behind).</summary>
    public string ForecastUrl { get; set; } = "https://api.open-meteo.com/v1/forecast";
    public string ArchiveUrl { get; set; } = "https://archive-api.open-meteo.com/v1/archive";
    public int TimeoutSeconds { get; set; } = 10;
}

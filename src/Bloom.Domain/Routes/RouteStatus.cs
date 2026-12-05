namespace Bloom.Domain.Routes;

public enum RouteStatus
{
    /// <summary>Stats, streams and polyline are stored.</summary>
    Processed,
    /// <summary>The file couldn't be read (corrupt, no track points, unsupported format); the workout itself is fine.</summary>
    Unprocessable,
}

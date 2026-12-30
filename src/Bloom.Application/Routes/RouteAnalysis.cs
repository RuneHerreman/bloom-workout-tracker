using Bloom.Domain.Routes.ValueObjects;

namespace Bloom.Application.Routes;

/// <summary>Everything derived from one track file.</summary>
/// <param name="Polyline">Null for an activity without GPS.</param>
public sealed record RouteAnalysis(RouteStats Stats, string? Polyline, RouteStreams Streams);

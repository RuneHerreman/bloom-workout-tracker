namespace Bloom.Shared.Exceptions;

/// <summary>No processed route for that workout (or it belongs to somebody else: the same answer on purpose).</summary>
public sealed class RouteNotFoundException(string message) : Exception(message) { }

/// <summary>The workout has a route file, but it couldn't be read; the message says why.</summary>
public sealed class RouteUnprocessableException(string message) : Exception(message) { }

/// <summary>A route query with an impossible range.</summary>
public sealed class InvalidRouteQueryException(string message) : BloomGeneralException(message) { }

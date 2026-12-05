namespace Bloom.Shared.Exceptions;

/// <summary>One record in an ingest batch can't be stored (bad source, date or value); reported per record.</summary>
public sealed class InvalidHealthRecordException(string message) : BloomGeneralException(message) { }

/// <summary>The user turned the health data module off, so Bloom takes no health data in.</summary>
public sealed class HealthDataOffException(string message) : Exception(message) { }

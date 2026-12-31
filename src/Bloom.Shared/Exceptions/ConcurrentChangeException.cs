namespace Bloom.Shared.Exceptions;

/// <summary>Someone else saved the same thing between reading it and saving it. Nothing was saved; trying again is safe.</summary>
public sealed class ConcurrentChangeException(Exception? inner = null)
    : Exception("This was changed at the same moment. Try again.", inner);

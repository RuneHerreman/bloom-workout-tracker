namespace Bloom.Shared.Exceptions;

/// <summary>An action that has to send an email right now (a test email) while this instance has no SMTP server configured.</summary>
public sealed class EmailNotConfiguredException(string message) : Exception(message) { }

/// <summary>The SMTP server was configured but refused or failed to deliver the message.</summary>
public sealed class EmailDeliveryException(string message, Exception? inner = null) : Exception(message, inner) { }

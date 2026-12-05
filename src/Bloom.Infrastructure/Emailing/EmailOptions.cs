namespace Bloom.Infrastructure.Emailing;

public enum SmtpTlsMode
{
    /// <summary>Plain text. Only for a trusted local relay or a test mail catcher.</summary>
    None,

    /// <summary>Connect in plain text, then upgrade with STARTTLS (usually port 587). The default.</summary>
    StartTls,

    /// <summary>TLS from the first byte, "implicit TLS" (usually port 465).</summary>
    SslOnConnect,
}

public class EmailOptions
{
    public const string SectionName = "Email";

    /// <summary>SMTP server host name. Empty = email is switched off.</summary>
    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;
    public string Username { get; set; } = string.Empty;

    /// <summary>Never commit a real value; set it through the environment (<c>Email__Password</c>).</summary>
    public string Password { get; set; } = string.Empty;
    public string FromAddress { get; set; } = string.Empty;
    public string FromName { get; set; } = "Bloom";
    public SmtpTlsMode Tls { get; set; } = SmtpTlsMode.StartTls;

    /// <summary>Email works when there is a server to talk to and an address to send from.</summary>
    public bool IsConfigured => !string.IsNullOrWhiteSpace(Host) && !string.IsNullOrWhiteSpace(FromAddress);
}

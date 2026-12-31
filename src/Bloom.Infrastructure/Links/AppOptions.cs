namespace Bloom.Infrastructure.Links;

public class AppOptions
{
    public const string SectionName = "App";

    /// <summary>
    /// Where people open Bloom in their browser, e.g. <c>https://bloom.example.com</c>. Used for links in emails.
    /// Not the same as <c>Webhooks:PublicBaseUrl</c>, which only exposes <c>/webhooks</c>. Empty = emails with links are not sent.
    /// </summary>
    public string BaseUrl { get; set; } = string.Empty;

    /// <summary>Whether new accounts can be made. Off: the accounts that exist keep working, nobody can add one.</summary>
    public bool RegistrationOpen { get; set; } = true;

    public bool IsConfigured =>
        Uri.TryCreate(BaseUrl, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https";
}

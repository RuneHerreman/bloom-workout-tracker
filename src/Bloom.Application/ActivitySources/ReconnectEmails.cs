using Bloom.Application.Contracts.Ports;
using Bloom.Application.Emailing;
using Bloom.Domain.ActivitySources;
using Bloom.Domain.Users;
using Microsoft.Extensions.Logging;

namespace Bloom.Application.ActivitySources;

/// <summary>
/// Mails someone who opted in that a connected app refused Bloom's access, once until the app has worked again
/// (<see cref="ActivitySourceConnection.ReconnectEmailSentAt"/>). The sync jobs call it.
/// </summary>
public class ReconnectEmails(
    IUnitOfWork uow,
    IEmailSender sender,
    IAppLinks links,
    ILogger<ReconnectEmails> logger
)
{
    // Also used for people whose app language isn't known.
    private static readonly EmailTemplate English = Template(
        "Reconnect {{source}} to Bloom", "Hi {{name}},",
        "{{source}} no longer accepts Bloom's access, so nothing new comes in from it.",
        "Reconnect {{source}}", "You get this email because Connection problems is on in your notification settings.");

    private static readonly Dictionary<string, EmailTemplate> Translated = new()
    {
        ["nl"] = Template(
            "Koppel {{source}} opnieuw aan Bloom", "Hallo {{name}},",
            "{{source}} aanvaardt de toegang van Bloom niet meer, dus er komt niets nieuws meer binnen.",
            "Koppel {{source}} opnieuw", "Je krijgt deze e-mail omdat Verbindingsproblemen aanstaat in je meldingsinstellingen."),
        ["fr"] = Template(
            "Reconnectez {{source}} à Bloom", "Bonjour {{name}},",
            "{{source}} n'accepte plus l'accès de Bloom : plus rien de nouveau n'arrive.",
            "Reconnecter {{source}}", "Vous recevez cet e-mail parce que Problèmes de connexion est activé dans vos notifications."),
        ["de"] = Template(
            "{{source}} erneut mit Bloom verbinden", "Hallo {{name}},",
            "{{source}} akzeptiert den Zugriff von Bloom nicht mehr, deshalb kommt nichts Neues an.",
            "{{source}} erneut verbinden", "Du bekommst diese E-Mail, weil Verbindungsprobleme in deinen Benachrichtigungen eingeschaltet ist."),
    };

    private static EmailTemplate Template(string subject, string greeting, string problem, string action, string why) => new(
        subject,
        $"<p>{greeting}</p><p>{problem}</p><p><a href=\"{{{{link}}}}\">{action}</a></p><p>{why}</p>",
        $"{greeting}\n\n{problem}\n\n{action}: {{{{link}}}}\n\n{why}\n");

    /// <summary>For the sync jobs: reads the connection again, without what the failed sync left behind, and never stops the job.</summary>
    public async Task SendFresh(ActivitySourceConnectionId id, string sourceName, CancellationToken ct)
    {
        try
        {
            uow.Discard();
            if (await uow.Repo<IActivitySourceConnectionRepository>().ById(id) is { HasValue: true } conn) await Send(conn.Value, sourceName, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Reconnect email for connection {ConnectionId} failed", id.Value);
        }
    }

    public async Task Send(ActivitySourceConnection conn, string sourceName, CancellationToken ct)
    {
        if (conn.ReconnectEmailSentAt is not null) return;
        var found = await uow.Repo<IUserRepository>().ById(conn.UserId);
        if (!found.HasValue || !found.Value.Preferences.ConnectionProblemNotification) return;
        var user = found.Value;
        if (!sender.IsConfigured)
        {
            logger.LogWarning("Reconnect email to user {UserId} skipped: email isn't configured", user.Id.Value);
            return;
        }
        var link = links.ConnectedApps();
        if (link is null)
        {
            logger.LogWarning("Reconnect email to user {UserId} skipped: set App:BaseUrl so the email can link to Bloom", user.Id.Value);
            return;
        }

        var name = user.CallName;
        var message = Translated.GetValueOrDefault(user.Language ?? "en", English).Render(user.Email.Value, new Dictionary<string, string>
        {
            ["name"] = name,
            ["source"] = sourceName,
            ["link"] = link,
        }, name);
        try
        {
            if (!await sender.Send(message, ct)) return;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Reconnect email to user {UserId} failed; trying again at the next sync", user.Id.Value);
            return;
        }

        conn.MarkReconnectEmailSent(DateTime.UtcNow);
        await uow.Repo<IActivitySourceConnectionRepository>().Save(conn);
        await uow.Do(ct);
    }
}

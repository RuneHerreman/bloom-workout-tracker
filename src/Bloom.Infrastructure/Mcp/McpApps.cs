using System.ComponentModel;
using System.Text.Json.Nodes;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace Bloom.Infrastructure.Mcp;

/// <summary>
/// MCP Apps (#308, the ext-apps extension, protocol 2026-01-26): small widgets a client that supports them shows in
/// the chat instead of the text. A tool links one in its <c>_meta.ui.resourceUri</c> (plus the older flat
/// <c>ui/resourceUri</c> key, <c>[McpMeta]</c> on the tool; the call filter copies <c>_meta.ui</c> onto the result); the page is a <c>ui://</c>
/// resource, served from the files in <c>Mcp/Apps</c> with the shared CSS and bridge put inline, so it loads nothing
/// from anywhere. The widgets get the tool's result from the host and call tools back through it, never the API.
/// Clients without MCP Apps ignore the <c>_meta</c> and get the same text as before.
/// </summary>
[McpServerResourceType]
public sealed class McpApps
{
    public const string MimeType = "text/html;profile=mcp-app";
    public const string SetLogger = "ui://bloom/set-logger";
    public const string Readiness = "ui://bloom/readiness";
    public const string Week = "ui://bloom/week";

    /// <summary>The <c>_meta.ui</c> of a tool that shows the widget, for <c>[McpMeta("ui", JsonValue = ...)]</c>.</summary>
    public const string SetLoggerUi = "{\"resourceUri\":\"" + SetLogger + "\"}";
    public const string ReadinessUi = "{\"resourceUri\":\"" + Readiness + "\"}";
    public const string WeekUi = "{\"resourceUri\":\"" + Week + "\"}";

    private static readonly Lazy<string> Css = new(() => File("widget.css"));
    private static readonly Lazy<string> Bridge = new(() => File("bridge.js"));

    [McpServerResource(UriTemplate = SetLogger, Name = "set_logger", Title = "Set logger", MimeType = MimeType), Description(
        "Widget for log_sets: today's workout with steppers to log the next set.")]
    public static TextResourceContents SetLoggerPage() => Page(SetLogger, "set-logger.html");

    [McpServerResource(UriTemplate = Readiness, Name = "readiness_gauge", Title = "Readiness gauge", MimeType = MimeType), Description(
        "Widget for get_readiness: a gauge with the reasons and each signal against its normal range.")]
    public static TextResourceContents ReadinessPage() => Page(Readiness, "readiness.html");

    [McpServerResource(UriTemplate = Week, Name = "week_heatmap", Title = "Week heatmap", MimeType = MimeType), Description(
        "Widget for get_weekly_summary: the week's sessions and muscle groups per day as a heatmap.")]
    public static TextResourceContents WeekPage() => Page(Week, "week.html");

    private static TextResourceContents Page(string uri, string name) => new()
    {
        Uri = uri,
        MimeType = MimeType,
        Text = File(name).Replace("/*WIDGET_CSS*/", Css.Value, StringComparison.Ordinal).Replace("/*BRIDGE_JS*/", Bridge.Value, StringComparison.Ordinal),
        // No network at all: the page carries everything it needs, so the host's strictest CSP fits.
        Meta = new JsonObject { ["ui"] = new JsonObject { ["prefersBorder"] = false } },
    };

    private static string File(string name)
    {
        using var stream = typeof(McpApps).Assembly.GetManifestResourceStream($"Bloom.Infrastructure.Mcp.Apps.{name}")
            ?? throw new InvalidOperationException($"The MCP App file {name} is not embedded.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }
}

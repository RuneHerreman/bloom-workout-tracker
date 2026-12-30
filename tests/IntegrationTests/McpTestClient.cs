using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace IntegrationTests;

/// <summary>Talks to the MCP endpoint the way a client with a personal access token does.</summary>
internal static class McpTestClient
{
    public static async Task<HttpClient> SignedIn(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        var login = await client.PostAsJsonAsync("/api/users/login",
            new { email = BloomApiFactory.SeedEmail, password = BloomApiFactory.SeedPassword });
        login.EnsureSuccessStatusCode();
        return client;
    }

    /// <summary>A new user of its own, signed in: for tests that leave state the shared seeded user must not keep (a nutrition goal).</summary>
    public static async Task<HttpClient> SignedUpFresh(BloomApiFactory factory)
    {
        var client = factory.NewClient();
        var email = $"mcp-{Guid.NewGuid():N}@example.com";
        (await client.PostAsJsonAsync("/api/users/register", new
        {
            email,
            password = "Str0ng-Passw0rd!",
        })).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync("/api/users/login", new { email, password = "Str0ng-Passw0rd!" })).EnsureSuccessStatusCode();
        (await client.PutAsJsonAsync("/api/users/me", new
        {
            email,
            username = $"mcp{Guid.NewGuid():N}"[..20],
            firstName = "Fresh",
            lastName = "Person",
            weight = 80,
            height = 180,
            activeDays = 3,
            birthDate = "1990-01-01",
        })).EnsureSuccessStatusCode();
        return client;
    }

    public static async Task<HttpClient> WithToken(BloomApiFactory factory, HttpClient session, params string[] scopes)
    {
        var response = await session.PostAsJsonAsync("/api/users/me/access-tokens", new { name = $"mcp {Guid.NewGuid():N}", scopes });
        response.EnsureSuccessStatusCode();
        var secret = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("secret").GetString();
        var client = factory.NewClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return client;
    }

    private static readonly System.Runtime.CompilerServices.ConditionalWeakTable<HttpClient, string> Sessions = new();

    /// <summary>One JSON-RPC call, after the initialize handshake once per client; the answer comes as JSON or as one server-sent event.</summary>
    public static async Task<JsonElement> Call(HttpClient client, string method, object parameters) =>
        (await Message(client, method, parameters)).GetProperty("result");

    /// <summary>As <see cref="Call"/>, but the whole JSON-RPC answer, so an error can be looked at.</summary>
    public static async Task<JsonElement> Message(HttpClient client, string method, object parameters)
    {
        if (!Sessions.TryGetValue(client, out var session))
        {
            var (_, id) = await Post(client, null, "initialize", new
            {
                protocolVersion = "2025-06-18",
                capabilities = new { },
                clientInfo = new { name = "bloom-tests", version = "1" },
            });
            session = id ?? "";
            Sessions.Add(client, session);
            await Post(client, session, "notifications/initialized", new { }, notification: true);
        }
        return (await Post(client, session, method, parameters)).Message;
    }

    private static async Task<(JsonElement Message, string? SessionId)> Post(
        HttpClient client, string? session, string method, object parameters, bool notification = false)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/mcp")
        {
            Content = notification
                ? JsonContent.Create(new { jsonrpc = "2.0", method, @params = parameters })
                : JsonContent.Create(new { jsonrpc = "2.0", id = 1, method, @params = parameters }),
        };
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Accept.ParseAdd("text/event-stream");
        if (!string.IsNullOrEmpty(session)) request.Headers.Add("Mcp-Session-Id", session);
        var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, $"{response.StatusCode}: {text}");
        var id = response.Headers.TryGetValues("Mcp-Session-Id", out var ids) ? ids.First() : null;
        if (notification || string.IsNullOrWhiteSpace(text)) return (default, id);
        var json = text.TrimStart().StartsWith('{') ? text : text.Split('\n').Last(l => l.StartsWith("data:", StringComparison.Ordinal))[5..];
        return (JsonElement.Parse(json), id);
    }

    public static Task<JsonElement> Tools(HttpClient client) => Call(client, "tools/list", new { });
}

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

    public static async Task<HttpClient> WithToken(BloomApiFactory factory, HttpClient session, params string[] scopes)
    {
        var response = await session.PostAsJsonAsync("/api/users/me/access-tokens", new { name = $"mcp {Guid.NewGuid():N}", scopes });
        response.EnsureSuccessStatusCode();
        var secret = (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("secret").GetString();
        var client = factory.NewClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secret);
        return client;
    }

    /// <summary>One JSON-RPC call; the answer comes as JSON or as one server-sent event.</summary>
    public static async Task<JsonElement> Call(HttpClient client, string method, object parameters)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/mcp")
        {
            Content = JsonContent.Create(new { jsonrpc = "2.0", id = 1, method, @params = parameters }),
        };
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Accept.ParseAdd("text/event-stream");
        var response = await client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, $"{response.StatusCode}: {text}");
        var json = text.TrimStart().StartsWith('{') ? text : text.Split('\n').Last(l => l.StartsWith("data:", StringComparison.Ordinal))[5..];
        return JsonElement.Parse(json).GetProperty("result");
    }

    public static Task<JsonElement> Tools(HttpClient client) => Call(client, "tools/list", new { });
}

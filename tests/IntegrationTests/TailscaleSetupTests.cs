using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;

namespace IntegrationTests;

/// <summary>
/// The shipped config/with-tailscale files in a real nginx. The API and frontend share the tailscale container's
/// network there, so the API is on localhost and the compose service names don't resolve; here a stand-in API listens
/// on the same address.
/// </summary>
[Collection(PostgresCollection.Name)]
public class TailscaleSetupTests(PostgresFixture docker)
{
    private const string StandInApi = """
        server {
            listen 127.0.0.1:5000;
            default_type text/plain;
            location / { return 200 "api $request_method $request_uri"; }
        }
        """;

    [SkippableFact]
    public async Task The_frontend_starts_and_its_healthcheck_passes()
    {
        docker.SkipIfUnavailable();
        await using var nginx = await Start();

        await AssertSucceeds(nginx, HealthcheckCommand());
    }

    [SkippableFact]
    public async Task A_health_export_upload_reaches_the_api()
    {
        docker.SkipIfUnavailable();
        await using var nginx = await Start();

        var answer = await AssertSucceeds(nginx, ["wget", "-qO-", "--post-data=export", "http://127.0.0.1:80/api/health/imports"]);

        Assert.Equal("api POST /api/health/imports", answer);
    }

    private static async Task<IContainer> Start()
    {
        var container = new ContainerBuilder("nginx:alpine") // the frontend image's base
            .WithResourceMapping(File.ReadAllBytes(ConfigFile("nginx.conf")), FilePath.Of("/etc/nginx/conf.d/default.conf"))
            .WithResourceMapping(Encoding.UTF8.GetBytes(StandInApi), FilePath.Of("/etc/nginx/conf.d/stand-in-api.conf"))
            .Build();
        await container.StartAsync();
        return container;
    }

    /// <summary>Retries while nginx starts; when it never answers, the failure shows nginx's own log.</summary>
    private static async Task<string> AssertSucceeds(IContainer container, IList<string> command)
    {
        var error = "";
        for (var attempt = 0; attempt < 20; attempt++)
        {
            try
            {
                var result = await container.ExecAsync(command);
                if (result.ExitCode == 0) return result.Stdout;
                error = result.Stderr;
            }
            catch (Exception ex)
            {
                error = ex.Message; // nginx stopped, so nothing can run in its container
            }
            await Task.Delay(250);
        }

        var (_, log) = await container.GetLogsAsync();
        Assert.Fail($"`{string.Join(' ', command)}` failed: {error}\nnginx log:\n{log}");
        return "";
    }

    /// <summary>The command after CMD in the frontend service's healthcheck.</summary>
    private static List<string> HealthcheckCommand()
    {
        var frontend = Regex.Match(File.ReadAllText(ConfigFile("docker-compose.yml")), @"^  frontend:.*?^      test: (\[.*?\])", RegexOptions.Multiline | RegexOptions.Singleline);
        Assert.True(frontend.Success, "The frontend service has no healthcheck.");
        return [.. JsonSerializer.Deserialize<string[]>(frontend.Groups[1].Value)!.Skip(1)];
    }

    private static string ConfigFile(string name) => Path.Combine(AppContext.BaseDirectory, "with-tailscale", name);
}

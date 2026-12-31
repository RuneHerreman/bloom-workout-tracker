using System.Net;
using Bloom.Infrastructure.WebApi;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace UnitTests.Infrastructure.WebApi;

public sealed class TrustedProxiesTests
{
    /// <summary>The address the API takes for the client's.</summary>
    private static async Task<string> Client(string connection, string forwardedFor, string[]? configured = null, string[]? attached = null)
    {
        var options = new ForwardedHeadersOptions();
        TrustedProxies.Configure(options, configured ?? [], (attached ?? []).Select(n => System.Net.IPNetwork.Parse(n)));
        var context = new DefaultHttpContext();
        context.Connection.RemoteIpAddress = IPAddress.Parse(connection);
        context.Request.Headers["X-Forwarded-For"] = forwardedFor;
        await new ForwardedHeadersMiddleware(_ => Task.CompletedTask, NullLoggerFactory.Instance, Options.Create(options)).Invoke(context);
        return context.Connection.RemoteIpAddress!.ToString();
    }

    [Theory]
    [InlineData("172.18.0.3", "203.0.113.7")]              // local-run: nginx in the Docker network
    [InlineData("172.18.0.3", "203.0.113.7, 172.18.0.1")]  // a proxy on the host (DuckDNS with TLS) in front of it, through Docker's gateway
    [InlineData("127.0.0.1", "203.0.113.7, 127.0.0.1")]    // with-tailscale: Tailscale serve and nginx, all on localhost
    [InlineData("127.0.0.1", "100.101.102.103, 127.0.0.1")]
    public async Task The_shipped_setups_see_the_real_client(string connection, string forwardedFor) =>
        Assert.Equal(forwardedFor.Split(',')[0], await Client(connection, forwardedFor));

    [Theory]
    [InlineData("192.168.1.50")]
    [InlineData("10.0.0.50")]
    public async Task Another_machine_on_the_network_cannot_make_up_an_address(string machine)
    {
        Assert.Equal(machine, await Client(machine, "198.51.100.1"));
        Assert.Equal(machine, await Client("172.18.0.3", $"198.51.100.1, {machine}"));
    }

    [Fact]
    public async Task A_proxy_on_another_machine_is_trusted_once_it_is_in_the_settings()
    {
        Assert.Equal("203.0.113.7", await Client("172.18.0.3", "203.0.113.7, 192.168.1.5", ["192.168.1.5"]));
        Assert.Equal("192.168.1.6", await Client("172.18.0.3", "203.0.113.7, 192.168.1.6", ["192.168.1.5"]));
        Assert.Equal("203.0.113.7", await Client("172.18.0.3", "203.0.113.7, 192.168.1.6", ["192.168.1.0/24"]));
        await Assert.ThrowsAsync<InvalidOperationException>(() => Client("127.0.0.1", "203.0.113.7", ["my-proxy"]));
    }

    [Fact]
    public async Task A_Docker_network_in_another_range_is_trusted_too() =>
        Assert.Equal("203.0.113.7", await Client("192.168.16.3", "203.0.113.7", attached: ["192.168.16.0/20"]));
}

using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.HttpOverrides;

namespace Bloom.Infrastructure.WebApi;

/// <summary>
/// The API runs behind nginx (and Tailscale serve, or another proxy), which terminate TLS and pass on the client's
/// address. Only proxies on this machine or a private network are believed: an address a client makes up itself in
/// X-Forwarded-For is never reached, so it can't dodge the rate limits.
/// </summary>
public static class TrustedProxies
{
    public static void Configure(ForwardedHeadersOptions options)
    {
        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        options.ForwardLimit = null;
        options.KnownProxies.Clear();
        options.KnownIPNetworks.Clear();
        foreach (var network in (string[])["127.0.0.0/8", "::1/128", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "fc00::/7"])
            options.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(network));
    }
}

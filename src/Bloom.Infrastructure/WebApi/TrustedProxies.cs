using System.Net;
using System.Net.NetworkInformation;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.HttpOverrides;

namespace Bloom.Infrastructure.WebApi;

/// <summary>
/// The API runs behind nginx (and Tailscale serve, or another proxy), which terminate TLS and pass on the client's address.
/// Only the proxy is believed. Unless the settings name it, that is this machine and its Docker network, where the shipped
/// setups run nginx; not the home network, where any device could make up an address and so dodge the rate limits.
/// </summary>
public static class TrustedProxies
{
    /// <summary>A list of addresses or networks (<c>TrustedProxies__0=192.168.1.5</c> in an env file), for a proxy on another machine. Added to the defaults.</summary>
    public const string SettingName = "TrustedProxies";

    public static void Configure(ForwardedHeadersOptions options, IReadOnlyCollection<string> configured) =>
        Configure(options, configured, InContainer ? AttachedNetworks() : []);

    /// <param name="attached">The networks of the container the API runs in.</param>
    public static void Configure(ForwardedHeadersOptions options, IReadOnlyCollection<string> configured, IEnumerable<System.Net.IPNetwork> attached)
    {
        options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
        options.ForwardLimit = null;
        options.KnownProxies.Clear();
        options.KnownIPNetworks.Clear();
        // 172.16.0.0/12 is where Docker makes its networks, also one the outer proxy shares with nginx but not with the API.
        foreach (var network in (string[])["127.0.0.0/8", "::1/128", "172.16.0.0/12"])
            options.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(network));
        foreach (var network in attached.Concat(configured.Select(Parse)))
            options.KnownIPNetworks.Add(network);
    }

    private static System.Net.IPNetwork Parse(string value)
    {
        var text = value.Trim();
        if (IPAddress.TryParse(text, out var address)) return new System.Net.IPNetwork(address, address.GetAddressBytes().Length * 8);
        return System.Net.IPNetwork.TryParse(text, out var network)
            ? network
            : throw new InvalidOperationException($"{SettingName}: '{value}' is not an address or a network, such as 192.168.1.5 or 192.168.1.0/24.");
    }

    /// <summary>Set in Microsoft's .NET images. Outside one, the network this machine is on is the home network.</summary>
    private static bool InContainer => string.Equals(Environment.GetEnvironmentVariable("DOTNET_RUNNING_IN_CONTAINER"), "true", StringComparison.OrdinalIgnoreCase);

    /// <summary>Docker takes other ranges (192.168.…) once it has many networks.</summary>
    private static IEnumerable<System.Net.IPNetwork> AttachedNetworks() =>
        NetworkInterface.GetAllNetworkInterfaces()
            .Where(i => i.OperationalStatus == OperationalStatus.Up && i.NetworkInterfaceType == NetworkInterfaceType.Ethernet)
            .SelectMany(i => i.GetIPProperties().UnicastAddresses)
            .Where(a => a.Address.AddressFamily == System.Net.Sockets.AddressFamily.InterNetwork)
            .Select(a => new System.Net.IPNetwork(Masked(a.Address, a.IPv4Mask), a.PrefixLength));

    private static IPAddress Masked(IPAddress address, IPAddress mask) =>
        new([.. address.GetAddressBytes().Zip(mask.GetAddressBytes(), (a, m) => (byte)(a & m))]);
}

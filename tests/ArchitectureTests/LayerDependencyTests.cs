using static ArchitectureTests.Layers;

namespace ArchitectureTests;

/// <summary>
/// The dependency rule: source code dependencies point inward only.
/// Domain knows nothing but itself (and Shared); Application knows Domain;
/// Infrastructure (adapters) knows Application and Domain; only Main (composition root) knows everything.
/// </summary>
public class LayerDependencyTests
{
    [Fact]
    public void Shared_depends_on_no_other_layer() =>
        RuleAssert.Holds(
            TypesIn(Shared).ShouldNot().HaveDependencyOnAny(DomainNs, ApplicationNs, InfrastructureNs, MainNs).GetResult(),
            "Bloom.Shared is the innermost kernel (exceptions); it must not reference any other Bloom layer.");

    [Fact]
    public void Domain_does_not_depend_on_outer_layers() =>
        RuleAssert.Holds(
            TypesIn(Domain).ShouldNot().HaveDependencyOnAny(ApplicationNs, InfrastructureNs, MainNs).GetResult(),
            "Domain is the core: it must not know use cases, adapters or the composition root.");

    [Fact]
    public void The_core_names_no_vendor_in_its_types()
    {
        // Sources (Strava, Google Health, …) are adapters behind IActivitySource / IHealthDataSource; the core only knows the ports.
        // The stored vendor values in the Health enums are the one place a name remains (until sources get an open id).
        var vendors = new[] { "Google", "Strava", "IntervalsIcu" };
        var offenders = Domain.GetTypes().Concat(Application.GetTypes())
            .Where(t => !t.IsNested && !t.Name.StartsWith('<') && vendors.Any(v => t.Name.Contains(v, StringComparison.Ordinal)))
            .Select(t => t.FullName).ToList();
        Assert.True(offenders.Count == 0, "Vendor-named types in Domain/Application: " + string.Join(", ", offenders));
    }

    [Fact]
    public void Domain_does_not_depend_on_frameworks() =>
        RuleAssert.Holds(
            TypesIn(Domain).ShouldNot().HaveDependencyOnAny([.. Frameworks, "Microsoft.Extensions.Logging"]).GetResult(),
            "Domain must be plain C#: no web, persistence, HTTP, configuration, DI or logging types.");

    [Fact]
    public void Application_does_not_depend_on_adapters_or_composition_root() =>
        RuleAssert.Holds(
            TypesIn(Application).ShouldNot().HaveDependencyOnAny(InfrastructureNs, MainNs).GetResult(),
            "Application must reach the outside world through ports in Bloom.Application.Contracts.Ports, never adapters.");

    [Fact]
    public void Application_does_not_depend_on_frameworks() =>
        RuleAssert.Holds(
            TypesIn(Application).ShouldNot().HaveDependencyOnAny(Frameworks).GetResult(),
            "Application may use logging abstractions only; HTTP, EF, ASP.NET, config and DI belong to adapters / Main.");

    [Fact]
    public void Application_only_sees_the_email_port_not_the_mail_library() =>
        RuleAssert.Holds(
            TypesIn(Application).ShouldNot().HaveDependencyOnAny("MailKit", "MimeKit").GetResult(),
            "Application sends email through IEmailSender only; MailKit/MimeKit belong to the SMTP adapter in Bloom.Infrastructure.Emailing.");

    [Fact]
    public void Infrastructure_does_not_depend_on_composition_root() =>
        RuleAssert.Holds(
            TypesIn(Infrastructure).ShouldNot().HaveDependencyOn(MainNs).GetResult(),
            "Adapters must not reference Bloom.Main; wiring flows from Main outward, not back.");
}

using Bloom.Application.Contracts.Ports;
using Bloom.Domain.Shared;
using static ArchitectureTests.Layers;

namespace ArchitectureTests;

/// <summary>Ports and adapters: driving adapters (WebApi) call use cases; driven adapters implement ports.</summary>
public class AdapterTests
{
    private static string[] RepositoryInterfaces() =>
        Domain.GetTypes()
            .Where(t => t.IsInterface && typeof(IRepository).IsAssignableFrom(t))
            .Select(t => t.FullName!.Split('`')[0])
            .ToArray();

    [Fact]
    public void WebApi_talks_to_use_cases_not_to_persistence() =>
        RuleAssert.Holds(
            TypesIn(Infrastructure).That().ResideInNamespace(WebApiNs)
                .ShouldNot().HaveDependencyOnAny([
                    PersistenceNs,
                    "Microsoft.EntityFrameworkCore",
                    typeof(IUnitOfWork).FullName!,
                    .. RepositoryInterfaces(),
                ]).GetResult(),
            "Controllers are driving adapters: they translate HTTP into an IUseCase call. " +
            "Repositories, the unit of work and EF stay behind the use case.");

    [Fact]
    public void Mcp_tools_only_call_use_cases() =>
        RuleAssert.Holds(
            TypesIn(Infrastructure).That().ResideInNamespace("Bloom.Infrastructure.Mcp")
                .ShouldNot().HaveDependencyOnAny([
                    PersistenceNs,
                    "Microsoft.EntityFrameworkCore",
                    typeof(IUnitOfWork).FullName!,
                    .. RepositoryInterfaces(),
                    .. Application.GetTypes().Where(t => t.IsInterface && t.Name.EndsWith("Query", StringComparison.Ordinal)).Select(t => t.FullName!),
                ]).GetResult(),
            "MCP tools are driving adapters, like controllers: they call IUseCase and nothing behind it.");

    [Fact]
    public void Persistence_does_not_depend_on_WebApi() =>
        RuleAssert.Holds(
            TypesIn(Infrastructure).That().ResideInNamespace(PersistenceNs)
                .ShouldNot().HaveDependencyOn(WebApiNs).GetResult(),
            "Adapters are independent of each other; persistence must not know about HTTP endpoints.");

    [Fact]
    public void Repository_interfaces_are_declared_in_the_domain()
    {
        var misplaced = new[] { Application, Infrastructure }
            .SelectMany(a => a.GetTypes())
            .Where(t => t.IsInterface && typeof(IRepository).IsAssignableFrom(t));
        RuleAssert.None(misplaced, "Repository contracts are part of the domain model (one per aggregate) and live in Bloom.Domain.");
    }

    [Fact]
    public void Repositories_are_implemented_in_the_persistence_adapter()
    {
        var misplaced = new[] { Domain, Application, Infrastructure }
            .SelectMany(ConcreteTypes)
            .Where(t => typeof(IRepository).IsAssignableFrom(t))
            .Where(t => t.Namespace?.StartsWith(PersistenceNs) != true);
        RuleAssert.None(misplaced, "Repository implementations are driven adapters and belong under Bloom.Infrastructure.Persistence.");
    }

    [Fact]
    public void Ports_hold_only_interfaces_and_the_records_they_exchange() =>
        RuleAssert.None(
            ConcreteTypes(Application)
                .Where(t => t.Namespace == PortsNs)
                .Where(t => !Reflect.IsRecord(t) || !Reflect.IsImmutable(t)),
            "Bloom.Application.Contracts.Ports holds port interfaces plus the immutable records they exchange; " +
            "implementations go in an adapter.");

    /// <summary>
    /// Driven ports that an adapter must implement. A port in the list may never be implemented in the core.
    /// IUseCase / IPolicy are driving ports (implemented by Application itself), so they are not listed.
    /// </summary>
    private static readonly Type[] DrivenPorts =
    [
        typeof(IUnitOfWork), typeof(ICurrentUser), typeof(IPasswordHasher), typeof(ITokenIssuer), typeof(IAccessTokenSecrets), typeof(IActivitySource),
        typeof(IHealthDataSource), typeof(IHealthChangeInbox), typeof(IEmailSender), typeof(IAppLinks), typeof(IRegistrationSettings), typeof(IUnsubscribeTokens), typeof(IFoodDatabase), typeof(IWeatherProvider),
        typeof(ISearchExerciseCatalogQuery), typeof(IFindWorkoutTemplatesQuery), typeof(IFindLoggedWorkoutsQuery), typeof(IFindUsersQuery), typeof(ITrainingHistoryQuery), typeof(ITrainingDaysQuery), typeof(ITrainingSessionsQuery),
    ];

    [Fact]
    public void Driven_ports_are_implemented_only_by_infrastructure_adapters()
    {
        var misplaced = new[] { Domain, Application }
            .SelectMany(ConcreteTypes)
            .Where(t => DrivenPorts.Any(p => p.IsAssignableFrom(t)));
        RuleAssert.None(misplaced, "Driven ports (I/O: persistence, auth, external APIs) are implemented in Bloom.Infrastructure.");
    }

    [Fact]
    public void Every_driven_port_has_an_adapter()
    {
        var unimplemented = DrivenPorts.Where(p => !ConcreteTypes(Infrastructure).Any(p.IsAssignableFrom));
        RuleAssert.None(unimplemented, "Each driven port needs an adapter in Bloom.Infrastructure.");
    }
}

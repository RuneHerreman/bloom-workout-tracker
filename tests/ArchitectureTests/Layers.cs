using System.Reflection;
using NetArchTest.Rules;

namespace ArchitectureTests;

/// <summary>Assemblies and namespaces of the onion: Shared ← Domain ← Application ← Infrastructure ← Main.</summary>
internal static class Layers
{
    public static readonly Assembly Shared = typeof(Bloom.Shared.Exceptions.BloomGeneralException).Assembly;
    public static readonly Assembly Domain = typeof(Bloom.Domain.Shared.IRepository).Assembly;
    public static readonly Assembly Application = typeof(Bloom.Application.Contracts.Ports.IUnitOfWork).Assembly;
    public static readonly Assembly Infrastructure = typeof(Bloom.Infrastructure.WebApi.Routes).Assembly;

    public const string SharedNs = "Bloom.Shared";
    public const string DomainNs = "Bloom.Domain";
    public const string ApplicationNs = "Bloom.Application";
    public const string InfrastructureNs = "Bloom.Infrastructure";
    public const string MainNs = "Bloom.Main";

    public const string PortsNs = "Bloom.Application.Contracts.Ports";
    public const string WebApiNs = "Bloom.Infrastructure.WebApi";
    public const string PersistenceNs = "Bloom.Infrastructure.Persistence";

    /// <summary>Frameworks and drivers. The core (Domain, Application) reaches them only through ports.</summary>
    public static readonly string[] Frameworks =
    [
        "Microsoft.AspNetCore",
        "Microsoft.EntityFrameworkCore",
        "Npgsql",
        "System.Net.Http",
        "Microsoft.Extensions.Configuration",
        "Microsoft.Extensions.DependencyInjection",
        "Microsoft.Extensions.Options",
        "MailKit",
        "MimeKit",
    ];

    public static Types TypesIn(Assembly assembly) => Types.InAssembly(assembly);

    /// <summary>Concrete, non-compiler-generated classes, for reflection-based rules.</summary>
    public static IEnumerable<Type> ConcreteTypes(Assembly assembly) =>
        assembly.GetTypes().Where(t =>
            t is { IsClass: true, IsAbstract: false }
            && !t.IsDefined(typeof(System.Runtime.CompilerServices.CompilerGeneratedAttribute), false)
            && !t.Name.StartsWith('<'));
}

internal static class Reflect
{
    /// <summary>
    /// True when no public instance state can change after construction: public setters must be
    /// init-only and public fields readonly. (NetArchTest's BeImmutable treats <c>init</c> as mutable.)
    /// </summary>
    public static bool IsImmutable(Type t) =>
        t.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .All(p => p.SetMethod is not { IsPublic: true } setter || IsInitOnly(setter))
        && t.GetFields(BindingFlags.Public | BindingFlags.Instance).All(f => f.IsInitOnly);

    public static bool IsInitOnly(MethodInfo setter) =>
        setter.ReturnParameter.GetRequiredCustomModifiers()
            .Any(m => m.FullName == "System.Runtime.CompilerServices.IsExternalInit");

    /// <summary>C# records carry a compiler-generated <c>EqualityContract</c> property.</summary>
    public static bool IsRecord(Type t) =>
        t.GetProperty("EqualityContract", BindingFlags.NonPublic | BindingFlags.Instance) is not null;
}

internal static class RuleAssert
{
    public static void Holds(TestResult result, string because)
    {
        var offenders = result.FailingTypeNames ?? [];
        Assert.True(result.IsSuccessful,
            $"{because}\nOffending types:\n  - {string.Join("\n  - ", offenders)}");
    }

    public static void None(IEnumerable<Type> offenders, string because)
    {
        var list = offenders.Select(t => t.FullName).ToList();
        Assert.True(list.Count == 0, $"{because}\nOffending types:\n  - {string.Join("\n  - ", list)}");
    }
}

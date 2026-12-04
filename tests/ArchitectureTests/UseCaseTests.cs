using Bloom.Application.Contracts.Ports;
using static ArchitectureTests.Layers;

namespace ArchitectureTests;

/// <summary>Application layer conventions: one use case per class and per file, each implementing IUseCase.</summary>
public class UseCaseTests
{
    private static bool IsUseCase(Type t) =>
        t.GetInterfaces().Any(i => i.IsGenericType &&
            (i.GetGenericTypeDefinition() == typeof(IUseCase<,>) || i.GetGenericTypeDefinition() == typeof(IUseCase<>)));

    [Fact]
    public void Use_cases_live_in_the_application_layer()
    {
        // Infrastructure may only wrap a use case (decorators such as caching), never hold business logic of its own.
        var misplaced = new[] { Domain, Infrastructure }
            .SelectMany(ConcreteTypes)
            .Where(IsUseCase)
            .Where(t => !IsDecorator(t));
        RuleAssert.None(misplaced, "Use cases belong in Bloom.Application; an infrastructure IUseCase must decorate an inner one.");
    }

    [Fact]
    public void Use_cases_are_not_in_the_contracts_namespace()
    {
        var misplaced = ConcreteTypes(Application)
            .Where(IsUseCase)
            .Where(t => t.Namespace?.StartsWith("Bloom.Application.Contracts") == true);
        RuleAssert.None(misplaced, "Use cases are grouped by feature folder (Bloom.Application.<Feature>), not under Contracts.");
    }

    [Fact]
    public void Use_case_inputs_and_outputs_are_immutable_records() =>
        RuleAssert.None(
            ConcreteTypes(Application)
                .Where(t => t.Name.EndsWith("Input") || t.Name.EndsWith("Output"))
                .Where(t => !Reflect.IsRecord(t) || !Reflect.IsImmutable(t)),
            "Use case Input/Output types are data carriers across the boundary: records with init-only members.");

    // Screaming architecture: the file tree reads as the list of things the app does. One use case per file, named after
    // it, in the folder of its feature (= its namespace), e.g. Bloom.Application.Users.GetUserPreferences →
    // src/Bloom.Application/Users/GetUserPreferences.cs. Two use cases can't share a file, because each needs its own.
    [Fact]
    public void Each_use_case_has_its_own_file_named_after_it() =>
        RuleAssert.None(
            ConcreteTypes(Application).Where(IsUseCase).Where(t => !InOwnFile(t, "src")),
            "Put each use case in its own file named after it (<Feature>/<UseCase>.cs), together with its Input/Output records.");

    [Fact]
    public void Each_controller_has_its_own_file_named_after_it() =>
        RuleAssert.None(
            ConcreteTypes(Infrastructure)
                .Where(t => t.Namespace?.StartsWith("Bloom.Infrastructure.WebApi.Controllers") == true)
                .Where(t => t.IsAbstract && t.IsSealed && t.Name.EndsWith("Controller", StringComparison.Ordinal))
                .Where(t => !InOwnFile(t, "src")),
            "Put each controller in its own file named after it (Controllers/<Feature>/<Name>Controller.cs), with its request records.");

    /// <summary>Whether <c>src/&lt;namespace as folders&gt;/&lt;TypeName&gt;.cs</c> exists and declares the type.</summary>
    private static bool InOwnFile(Type t, string sourceDir)
    {
        var parts = t.Namespace!.Split('.');
        var project = string.Join('.', parts.Take(2)); // Bloom.Application, Bloom.Infrastructure
        var file = Path.Combine([RepoRoot(), sourceDir, project, .. parts.Skip(2), $"{t.Name}.cs"]);
        return File.Exists(file) && File.ReadAllText(file).Contains($"class {t.Name}", StringComparison.Ordinal);
    }

    private static string RepoRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, "BloomWorkoutTracker.slnx"))) return dir.FullName;
        throw new InvalidOperationException("Could not find the repository root (BloomWorkoutTracker.slnx).");
    }

    private static bool IsDecorator(Type t) =>
        t.GetConstructors().Any(c => c.GetParameters().Any(p => IsUseCaseInterface(p.ParameterType)));

    private static bool IsUseCaseInterface(Type t) =>
        t.IsGenericType && (t.GetGenericTypeDefinition() == typeof(IUseCase<,>) || t.GetGenericTypeDefinition() == typeof(IUseCase<>));
}

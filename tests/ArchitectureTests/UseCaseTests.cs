using Bloom.Application.Contracts.Ports;
using static ArchitectureTests.Layers;

namespace ArchitectureTests;

/// <summary>Application layer conventions: one use case per class, each implementing IUseCase.</summary>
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

    private static bool IsDecorator(Type t) =>
        t.GetConstructors().Any(c => c.GetParameters().Any(p => IsUseCaseInterface(p.ParameterType)));

    private static bool IsUseCaseInterface(Type t) =>
        t.IsGenericType && (t.GetGenericTypeDefinition() == typeof(IUseCase<,>) || t.GetGenericTypeDefinition() == typeof(IUseCase<>));
}

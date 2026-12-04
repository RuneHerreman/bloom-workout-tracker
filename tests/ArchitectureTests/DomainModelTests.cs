using Bloom.Domain.Shared;
using Bloom.Domain.Shared.DomainEvents;
using static ArchitectureTests.Layers;

namespace ArchitectureTests;

/// <summary>DDD building blocks: value objects, entities, aggregates and domain events.</summary>
public class DomainModelTests
{
    private static IEnumerable<Type> ValueObjects() =>
        ConcreteTypes(Domain).Where(t => typeof(ValueObject).IsAssignableFrom(t));

    private static IEnumerable<Type> DomainEvents() =>
        ConcreteTypes(Domain).Where(t => typeof(IDomainEvent).IsAssignableFrom(t));

    [Fact]
    public void Value_objects_are_immutable_records() =>
        RuleAssert.None(
            ValueObjects().Where(t => !Reflect.IsRecord(t) || !Reflect.IsImmutable(t)),
            "Value objects are defined by their values: records with init-only members.");

    [Fact]
    public void Value_objects_are_created_through_a_validating_factory() =>
        RuleAssert.None(
            ValueObjects().Where(t => t.GetConstructors().Any(c => !IsRecordCopyConstructor(c, t))),
            "Value object constructors stay private; expose a static Create(...) that validates, so invariants always hold.");

    [Fact]
    public void Value_objects_live_in_a_ValueObjects_namespace() =>
        RuleAssert.None(
            ValueObjects().Where(t => t.Namespace?.EndsWith(".ValueObjects") != true),
            "Keep value objects in <Aggregate>.ValueObjects so they are easy to find.");

    [Fact]
    public void ValueObjects_namespaces_only_contain_value_objects_and_enums() =>
        RuleAssert.None(
            ConcreteTypes(Domain)
                .Where(t => t.Namespace?.EndsWith(".ValueObjects") == true && !t.IsNested)
                .Where(t => !typeof(ValueObject).IsAssignableFrom(t)),
            "A class in a ValueObjects namespace must derive from ValueObject (unit enums are fine).");

    [Fact]
    public void DomainEvents_namespaces_only_contain_domain_events() =>
        RuleAssert.None(
            ConcreteTypes(Domain)
                .Where(t => t.Namespace?.EndsWith(".DomainEvents") == true && !t.IsNested)
                .Where(t => !typeof(IDomainEvent).IsAssignableFrom(t)),
            "Every class in a DomainEvents namespace is a domain event (implements IDomainEvent).");

    [Fact]
    public void Domain_events_live_in_DomainEvents_namespaces() =>
        RuleAssert.None(
            DomainEvents().Where(t => t.Namespace?.EndsWith(".DomainEvents") != true),
            "Domain events live next to their aggregate in <Aggregate>.DomainEvents.");

    [Fact]
    public void Domain_events_are_immutable() =>
        RuleAssert.None(
            DomainEvents().Where(t => !Reflect.IsImmutable(t)),
            "A domain event records something that already happened; its data cannot change.");

    [Fact]
    public void Every_aggregate_root_has_a_repository()
    {
        var repositoryTargets = RepositoryInterfaces()
            .SelectMany(t => t.GetInterfaces().Append(t))
            .Where(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(IRepository<,>))
            .Select(i => i.GetGenericArguments()[0])
            .ToHashSet();
        RuleAssert.None(
            ConcreteTypes(Domain).Where(t => typeof(IAggregateRoot).IsAssignableFrom(t) && !repositoryTargets.Contains(t)),
            "Aggregates are the unit of persistence: each needs an I<Aggregate>Repository : IRepository<TAggregate, TId>.");
    }

    [Fact]
    public void Repositories_never_return_child_entities()
    {
        var childEntities = ConcreteTypes(Domain)
            .Where(t => IsEntity(t) && !typeof(IAggregateRoot).IsAssignableFrom(t))
            .ToHashSet();
        RuleAssert.None(
            RepositoryInterfaces().Where(r => r.GetMethods().Any(m => Mentions(m.ReturnType, childEntities))),
            "Repositories return aggregate roots; child entities are loaded and changed through their root.");
    }

    [Fact]
    public void Entity_state_is_not_publicly_settable() =>
        RuleAssert.None(
            ConcreteTypes(Domain)
                .Where(IsEntity)
                .Where(t => t.GetProperties().Any(p => p.SetMethod is { IsPublic: true } s && !Reflect.IsInitOnly(s))),
            "Entities change through behaviour methods that enforce invariants, not public setters.");

    private static IEnumerable<Type> RepositoryInterfaces() =>
        Domain.GetTypes().Where(t => t.IsInterface && typeof(IRepository).IsAssignableFrom(t));

    private static bool IsEntity(Type t)
    {
        for (var b = t.BaseType; b is not null; b = b.BaseType)
            if (b.IsGenericType && b.GetGenericTypeDefinition() == typeof(Entity<>)) return true;
        return false;
    }

    private static bool IsRecordCopyConstructor(System.Reflection.ConstructorInfo c, Type t) =>
        c.GetParameters() is [var only] && only.ParameterType == t;

    private static bool Mentions(Type t, HashSet<Type> targets) =>
        targets.Contains(t)
        || (t.IsGenericType && t.GetGenericArguments().Any(a => Mentions(a, targets)))
        || (t.IsArray && Mentions(t.GetElementType()!, targets));
}

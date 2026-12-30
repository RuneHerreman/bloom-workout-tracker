using System.Reflection;
using Bloom.Application.Contracts;
using Bloom.Domain.LoggedWorkouts;
using Bloom.Domain.LoggedWorkouts.Enums;
using Bloom.Domain.Routes;
using Mono.Cecil;
using Mono.Cecil.Cil;
using static ArchitectureTests.Layers;

namespace ArchitectureTests;

/// <summary>
/// Everyday activity must never slip into what counts workouts (#392), so every read of logged workouts names the
/// <see cref="WorkoutKinds"/> it wants. On the query side <c>LoggedWorkoutReads</c> is the only way in and asks for them;
/// these tests fail for a read that goes around it.
/// </summary>
public class LoggedWorkoutReadTests
{
    private const string Reads = PersistenceNs + ".EntityFramework.Queries.LoggedWorkoutReads";
    private const string WorkoutRepository = PersistenceNs + ".EntityFramework.Repositories.LoggedWorkoutRepository";
    private const string RouteRepository = PersistenceNs + ".EntityFramework.Repositories.ActivityRouteRepository";
    private const string DomainContext = PersistenceNs + ".EntityFramework.Configuration.DomainDbContext";
    private const string QueryContext = PersistenceNs + ".EntityFramework.Configuration.QueryDbContext";

    /// <summary>Repository reads about one log the caller already means, or upkeep of what every log has, whatever its kind.</summary>
    private static readonly Dictionary<string, string> EveryKind = new()
    {
        ["ILoggedWorkoutRepository.ByClientId"] = "an offline log is saved once, whatever it is",
        ["ILoggedWorkoutRepository.ByExternalId"] = "an activity is imported once, whatever it became",
        ["ILoggedWorkoutRepository.ByIds"] = "the caller names the logs",
        ["ILoggedWorkoutRepository.GetExistingExternalIds"] = "an activity is imported once, whatever it became",
        ["ILoggedWorkoutRepository.WithoutTrack"] = "fetching missing tracks",
        ["IActivityRouteRepository.ByWorkout"] = "the caller names the log",
        ["IActivityRouteRepository.AllOfWorkout"] = "the caller names the log",
        ["IActivityRouteRepository.OfSport"] = "an exercise that changes, changes for every log",
        ["IActivityRouteRepository.WorkoutsNeedingRoute"] = "building routes",
        ["IActivityRouteRepository.NeedingZoneTimes"] = "route upkeep",
        ["IActivityRouteRepository.NeedingHeartRate"] = "route upkeep",
        ["IActivityRouteRepository.NeedingWeather"] = "route upkeep",
        ["IActivityRouteRepository.NeedingBestEfforts"] = "route upkeep",
    };

    [Fact]
    public void The_query_side_reads_logged_workouts_only_through_LoggedWorkoutReads()
    {
        var row = typeof(LoggedWorkoutData).FullName!;
        var offenders = Members().Where(m => m.Owner != Reads
            && m.Member is GenericInstanceMethod { Name: "Set" or "FromSqlRaw" or "FromSql" or "FromSqlInterpolated" or "SqlQuery" or "SqlQueryRaw" } call
            && call.GenericArguments.Any(a => a.FullName == row)).Select(m => m.Owner);
        None(offenders, "Read logged workouts with context.LoggedWorkouts(kinds) or context.LoggedWorkoutsWithoutTracks(kinds).");

        var sets = Module().GetType(QueryContext).Properties.Where(p => p.PropertyType.FullName.Contains(row, StringComparison.Ordinal));
        None(sets.Select(p => p.FullName), "A DbSet on QueryDbContext would be read without naming the kinds.");
    }

    [Fact]
    public void Repository_reads_that_take_the_kinds_filter_by_them()
    {
        var kinds = typeof(WorkoutKinds).FullName!;
        var reads = new[] { WorkoutRepository, RouteRepository }.SelectMany(r => Module().GetType(r).Methods)
            .Where(m => m.Name != "Of" && m.Parameters.Any(p => p.ParameterType.FullName == kinds)).ToList();
        Assert.NotEmpty(reads);
        None(reads.Where(m => !Bodies(m).SelectMany(b => b.Body.Instructions).Any(i => i.Operand is MethodReference { Name: "Of" } call
                && call.DeclaringType.FullName == m.DeclaringType.FullName))
            .Select(m => m.FullName), "A read that takes WorkoutKinds starts from Of(kinds).");
    }

    [Fact]
    public void Nobody_on_the_adapter_side_picks_the_kinds_itself()
    {
        string[] readers = [Reads, WorkoutRepository, RouteRepository];
        var calls = Methods().SelectMany(m => m.Method.Body.Instructions
            .Where(i => i.Operand is MethodReference call && readers.Contains(call.DeclaringType.FullName) && TakesKinds(call))
            .Select(i => (m.Owner, Read: (MethodReference)i.Operand, Kinds: i.Previous))).ToList();
        Assert.NotEmpty(calls);
        // The kinds are the last argument of these; they must come straight from a parameter (or the field an async method or lambda keeps it in).
        None(calls.Where(c => c.Read.Parameters[^1].ParameterType.FullName != typeof(WorkoutKinds).FullName || !IsParameter(c.Kinds)).Select(c => $"{c.Owner} → {c.Read.Name}"),
            "Pass on the WorkoutKinds the port was given, not one of your own.");
    }

    private static bool IsParameter(Instruction? kinds) => kinds?.OpCode.Code switch
    {
        Code.Ldarg or Code.Ldarg_S or Code.Ldarg_0 or Code.Ldarg_1 or Code.Ldarg_2 or Code.Ldarg_3 => true,
        Code.Ldfld => ((FieldReference)kinds.Operand).Name == "kinds",
        _ => false,
    };

    [Fact]
    public void Only_ActivityRouteRepository_reads_the_routes()
    {
        var route = typeof(ActivityRoute).FullName!;
        var offenders = Members().Where(m => m.Owner != RouteRepository && m.Owner != DomainContext
            && ((m.Member.DeclaringType?.FullName == DomainContext && m.Member.Name == "get_ActivityRoutes")
                || (m.Member is GenericInstanceMethod { Name: "Set" } call && call.GenericArguments.Any(a => a.FullName == route)))).Select(m => m.Owner)
            .Concat(Methods().Where(m => !m.Owner.Contains(".Migrations.", StringComparison.Ordinal)
                && m.Method.Body.Instructions.Any(i => i.Operand is string sql && sql.Contains("\"ActivityRoutes\"", StringComparison.Ordinal))).Select(m => m.Owner));
        None(offenders, "A route belongs to a log of some kind: read it through IActivityRouteRepository.");
    }

    [Fact]
    public void Raw_sql_over_logged_workouts_lives_in_LoggedWorkoutReads()
    {
        var offenders = Methods().Where(m => m.Owner != Reads && !m.Owner.Contains(".Migrations.", StringComparison.Ordinal)
                && m.Method.Body.Instructions.Any(i => i.Operand is string sql && sql.Contains("\"LoggedWorkouts\"", StringComparison.Ordinal)))
            .Select(m => m.Owner);
        None(offenders, "SQL that names the LoggedWorkouts table skips the kinds.");
    }

    [Fact]
    public void Only_the_repositories_that_name_the_kinds_use_the_domain_table()
    {
        string[] allowed =
        [
            WorkoutRepository,
            RouteRepository,
            PersistenceNs + ".EntityFramework.Seeders.DomainDbSeeder",
            DomainContext,
        ];
        var aggregate = typeof(LoggedWorkout).FullName!;
        var offenders = Members().Where(m => !allowed.Contains(m.Owner)
            && ((m.Member.DeclaringType?.FullName == DomainContext && m.Member.Name == "get_LoggedWorkouts")
                || (m.Member is GenericInstanceMethod { Name: "Set" } call && call.GenericArguments.Any(a => a.FullName == aggregate)))).Select(m => m.Owner);
        None(offenders, "Read logged workouts through ILoggedWorkoutRepository.");
    }

    [Fact]
    public void Repository_reads_name_the_kinds_or_say_why_every_kind_is_right()
    {
        var methods = new[] { typeof(ILoggedWorkoutRepository), typeof(IActivityRouteRepository) }
            .SelectMany(t => t.GetMethods()).ToDictionary(m => $"{m.DeclaringType!.Name}.{m.Name}", TakesKinds);
        None(methods.Where(m => !m.Value && !EveryKind.ContainsKey(m.Key)).Select(m => m.Key),
            "Give the read a WorkoutKinds parameter, or add it to EveryKind with the reason.");
        None(EveryKind.Keys.Where(k => !methods.TryGetValue(k, out var takes) || takes), "Stale entries in EveryKind.");
    }

    [Fact]
    public void Query_ports_over_logged_workouts_let_the_use_case_name_the_kinds()
    {
        var readers = Members().Where(m => m.Owner != Reads && m.Member.DeclaringType?.FullName == Reads).Select(m => m.Owner).Distinct().ToList();
        Assert.NotEmpty(readers);
        var ports = readers.SelectMany(r => Infrastructure.GetType(r, throwOnError: true)!.GetInterfaces()).Where(i => i.Namespace == PortsNs).Distinct();
        None(ports.SelectMany(p => p.GetMethods()).Where(m => !TakesKinds(m)).Select(m => $"{m.DeclaringType!.Name}.{m.Name}"),
            "A port that reads logged workouts takes a WorkoutKinds, so an adapter never decides it.");
    }

    [Fact]
    public void No_read_has_a_default_kind()
    {
        var parameters = new[] { Domain, Application, Infrastructure }.SelectMany(a => a.GetTypes())
            .Where(t => t.IsInterface || t.FullName == Reads)
            .SelectMany(t => t.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.Static))
            .SelectMany(m => m.GetParameters()).Where(p => p.ParameterType == typeof(WorkoutKinds) && p.HasDefaultValue);
        None(parameters.Select(p => $"{p.Member.DeclaringType!.Name}.{p.Member.Name}"), "A default makes it possible to forget the choice.");
    }

    private static bool TakesKinds(MethodInfo method) => method.GetParameters().Any(p => p.ParameterType == typeof(WorkoutKinds));

    private static bool TakesKinds(MethodReference method) => method.Parameters.Any(p => p.ParameterType.FullName == typeof(WorkoutKinds).FullName);

    /// <summary>The method and, when it is async, the state machine its body was compiled into.</summary>
    private static IEnumerable<MethodDefinition> Bodies(MethodDefinition method) =>
        method.CustomAttributes.FirstOrDefault(a => a.AttributeType.Name == "AsyncStateMachineAttribute")?.ConstructorArguments[0].Value is TypeReference machine
            ? [method, .. machine.Resolve().Methods.Where(m => m.HasBody)]
            : [method];

    private static readonly Lazy<ModuleDefinition> Loaded = new(() => ModuleDefinition.ReadModule(Infrastructure.Location));
    private static ModuleDefinition Module() => Loaded.Value;

    /// <summary>Every method with a body, with the class it was written in (lambdas and async bodies are compiled into nested ones).</summary>
    private static IEnumerable<(string Owner, MethodDefinition Method)> Methods() =>
        Module().GetTypes().SelectMany(t => t.Methods.Where(m => m.HasBody).Select(m => (Outermost(t).FullName, m)));

    private static IEnumerable<(string Owner, MemberReference Member)> Members() =>
        Methods().SelectMany(m => m.Method.Body.Instructions.Select(i => i.Operand).OfType<MemberReference>().Select(r => (m.Owner, r)));

    private static TypeDefinition Outermost(TypeDefinition type) => type.DeclaringType is { } outer ? Outermost(outer) : type;

    private static void None(IEnumerable<string> offenders, string because)
    {
        var list = offenders.Distinct().ToList();
        Assert.True(list.Count == 0, $"{because}\nOffenders:\n  - {string.Join("\n  - ", list)}");
    }
}

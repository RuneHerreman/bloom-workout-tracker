using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Reflection;
using static ArchitectureTests.Layers;

namespace ArchitectureTests;

/// <summary>DataAnnotations on API requests behave the same on every machine, whatever its culture.</summary>
public class RequestValidationTests
{
    private static IEnumerable<(string Where, RangeAttribute Range)> RangeAttributes()
    {
        const BindingFlags all = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance | BindingFlags.DeclaredOnly;
        foreach (var type in Infrastructure.GetTypes())
        {
            var members = type.GetProperties(all).Cast<ICustomAttributeProvider>()
                .Concat(type.GetConstructors(all).SelectMany(c => c.GetParameters()));
            foreach (var member in members)
            {
                foreach (var range in member.GetCustomAttributes(typeof(RangeAttribute), false).Cast<RangeAttribute>())
                    yield return ($"{type.FullName}.{(member as MemberInfo)?.Name ?? (member as ParameterInfo)?.Name}", range);
            }
        }
    }

    [Fact]
    public void Range_bounds_written_as_strings_parse_in_the_invariant_culture()
    {
        // #124: [Range(typeof(decimal), "0.1", "500")] parses "0.1" with the current culture and fails on nl-BE.
        var offenders = RangeAttributes()
            .Where(r => r.Range.Minimum is string || r.Range.Maximum is string)
            .Where(r => !r.Range.ParseLimitsInInvariantCulture || !r.Range.ConvertValueInInvariantCulture)
            .Select(r => r.Where)
            .Distinct()
            .ToList();

        Assert.True(offenders.Count == 0,
            "Range attributes with string bounds need ParseLimitsInInvariantCulture = true and " +
            "ConvertValueInInvariantCulture = true, or they break on decimal-comma machines: " +
            string.Join(", ", offenders));
    }

    [Fact]
    public void The_weight_bounds_validate_under_a_decimal_comma_culture()
    {
        var weights = RangeAttributes()
            .Where(r => r.Where.EndsWith(".Weight", StringComparison.Ordinal) && r.Range.Minimum is "0.1")
            .ToList();
        Assert.NotEmpty(weights);

        var culture = CultureInfo.CurrentCulture;
        CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("nl-BE");
        try
        {
            foreach (var (where, range) in weights)
            {
                Assert.True(range.IsValid(80.5m), where);
                Assert.False(range.IsValid(0m), where);
                Assert.False(range.IsValid(500.1m), where);
            }
        }
        finally
        {
            CultureInfo.CurrentCulture = culture;
        }
    }
}

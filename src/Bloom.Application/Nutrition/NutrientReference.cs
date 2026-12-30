using Bloom.Domain.Users;

namespace Bloom.Application.Nutrition;

/// <summary>Who the reference values are for. <paramref name="Kcal"/> is the day's calorie target, if one is set.</summary>
/// <param name="Age">Full years; <see cref="UnknownAge"/> when the birth date isn't known.</param>
public sealed record ReferenceProfile(int Age, Sex? Sex, double? WeightKg, int? Kcal)
{
    /// <summary>An adult to whom none of the values for the young or the old apply.</summary>
    public const int UnknownAge = 35;
}

/// <summary>A reference goal (<paramref name="Min"/>) and/or limit (<paramref name="Max"/>) and where each came from.</summary>
public sealed record ReferenceTarget(decimal? Min, decimal? Max, string Basis);

/// <summary>
/// Reference intakes for adults, worked out from age, sex, weight and the calorie target, so they follow a birthday, a
/// new weight or new targets with nothing stored. Per nutrient and per bound: EFSA first (PRI, else AI, for the goal;
/// UL or safe level for the limit); where EFSA gives no number, the US (NASEM DRIs, Dietary Guidelines); for limits
/// given only as "as low as possible", WHO's or the US share of calories. Pregnancy and lactation aren't covered.
/// Without a sex, the lower of the men's and women's value is used for both bounds.
/// Sources: EFSA DRV Finder (2017, updated ULs 2022–2024), NASEM DRI tables, WHO/FAO/UNU 2007 (amino acids),
/// WHO 2018 (trans fat), Dietary Guidelines for Americans 2020–2025.
/// </summary>
public static class NutrientReference
{
    private sealed record Bound(decimal Value, string Source);

    private const decimal KcalPerMj = 239.006m;

    private static readonly Dictionary<string, Func<ReferenceProfile, (Bound? Min, Bound? Max)>> Table = new(StringComparer.Ordinal)
    {
        ["fibre"] = _ => (new(25m, "EFSA AI"), null),
        ["added_sugars"] = p => (null, ShareOfKcal(p, 0.10m, 4m, "US DGA < 10 % of kcal")),
        ["saturated"] = p => (null, ShareOfKcal(p, 0.10m, 9m, "US DGA < 10 % of kcal")),
        ["trans"] = p => (null, ShareOfKcal(p, 0.01m, 9m, "WHO < 1 % of kcal")),
        ["omega_3_ala"] = p => (ShareOfKcal(p, 0.005m, 9m, "EFSA AI 0.5 % of kcal"), null),
        ["omega_6"] = p => (ShareOfKcal(p, 0.04m, 9m, "EFSA AI 4 % of kcal"), null),

        // Essential amino acids, mg per kg of body weight (WHO/FAO/UNU 2007); phenylalanine includes tyrosine.
        ["histidine"] = p => (PerKg(p, 10m), null),
        ["isoleucine"] = p => (PerKg(p, 20m), null),
        ["leucine"] = p => (PerKg(p, 39m), null),
        ["lysine"] = p => (PerKg(p, 30m), null),
        ["methionine"] = p => (PerKg(p, 10.4m), null),
        ["cystine"] = p => (PerKg(p, 4.1m), null),
        ["phenylalanine"] = p => (PerKg(p, 25m), null),
        ["threonine"] = p => (PerKg(p, 15m), null),
        ["tryptophan"] = p => (PerKg(p, 4m), null),
        ["valine"] = p => (PerKg(p, 26m), null),

        ["vitamin_a"] = p => (BySex(p, 750m, 650m, "EFSA PRI"), new(3000m, "EFSA UL")),
        ["b1_thiamine"] = p => (PerMj(p, 0.1m, "EFSA PRI 0.1 mg/MJ") ?? BySex(p, 1.2m, 1.1m, "US RDA"), null),
        ["b2_riboflavin"] = _ => (new(1.6m, "EFSA PRI"), null),
        ["b3_niacin"] = p => (PerMj(p, 1.6m, "EFSA PRI 1.6 mg/MJ") ?? BySex(p, 16m, 14m, "US RDA"), null),
        ["b5_pantothenic_acid"] = _ => (new(5m, "EFSA AI"), null),
        ["b6_pyridoxine"] = p => (BySex(p, 1.7m, 1.6m, "EFSA PRI"), new(12m, "EFSA UL")),
        ["b12_cobalamin"] = _ => (new(4m, "EFSA AI"), null),
        ["folate"] = _ => (new(330m, "EFSA PRI"), null),
        ["vitamin_c"] = p => (BySex(p, 110m, 95m, "EFSA PRI"), new(2000m, "US UL")),
        ["vitamin_d"] = _ => (new(15m, "EFSA AI"), new(100m, "EFSA UL")),
        ["vitamin_e"] = p => (BySex(p, 13m, 11m, "EFSA AI"), new(300m, "EFSA UL")),
        ["vitamin_k"] = _ => (new(70m, "EFSA AI"), null),

        ["calcium"] = p => (p.Age < 25 ? new(1000m, "EFSA PRI, 18–24") : new(950m, "EFSA PRI, 25+"), new(2500m, "EFSA UL")),
        ["copper"] = p => (BySex(p, 1.6m, 1.3m, "EFSA AI"), new(5m, "EFSA UL")),
        ["iron"] = p => (Iron(p), new(40m, "EFSA safe level")),
        ["magnesium"] = p => (BySex(p, 350m, 300m, "EFSA AI"), null),
        ["manganese"] = _ => (new(3m, "EFSA AI"), new(8m, "EFSA safe level")),
        ["phosphorus"] = p => (new(550m, "EFSA AI"), p.Age > 70 ? new(3000m, "US UL, 70+") : new(4000m, "US UL")),
        ["potassium"] = _ => (new(3500m, "EFSA AI"), null),
        ["selenium"] = _ => (new(70m, "EFSA AI"), new(255m, "EFSA UL")),
        ["sodium"] = _ => (null, new(2000m, "EFSA safe and adequate intake")),
        ["zinc"] = p => (BySex(p, 11.7m, 9.3m, "EFSA PRI"), new(25m, "EFSA UL")),

        ["water"] = p => (BySex(p, 2500m, 2000m, "EFSA AI, drinks included"), null),
        ["caffeine"] = _ => (null, new(400m, "EFSA safe level")),
    };

    /// <summary>Every nutrient with a reference value for this person; a nutrient left out has none.</summary>
    public static IReadOnlyDictionary<string, ReferenceTarget> For(ReferenceProfile profile)
    {
        var result = new Dictionary<string, ReferenceTarget>(StringComparer.Ordinal);
        foreach (var (key, rule) in Table)
        {
            var (min, max) = rule(profile);
            if (min is null && max is null) continue;
            var basis = min is not null && max is not null && min.Source != max.Source
                ? $"{min.Source}; limit {max.Source}"
                : (min ?? max)!.Source;
            result[key] = new ReferenceTarget(min?.Value, max?.Value, basis);
        }
        return result;
    }

    private static Bound BySex(ReferenceProfile p, decimal men, decimal women, string source) => p.Sex switch
    {
        Sex.Male => new(men, $"{source}, men"),
        Sex.Female => new(women, $"{source}, women"),
        _ => new(Math.Min(men, women), source),
    };

    private static Bound Iron(ReferenceProfile p) => p.Sex switch
    {
        Sex.Male => new(11m, "EFSA PRI, men"),
        Sex.Female when p.Age < 51 => new(16m, "EFSA PRI, women under 51"),
        Sex.Female => new(11m, "EFSA PRI, women 51+"),
        _ => new(11m, "EFSA PRI"),
    };

    private static Bound? ShareOfKcal(ReferenceProfile p, decimal share, decimal kcalPerG, string source) =>
        p.Kcal is { } kcal ? new(Math.Round(kcal * share / kcalPerG, 1, MidpointRounding.AwayFromZero), source) : null;

    private static Bound? PerMj(ReferenceProfile p, decimal mgPerMj, string source) =>
        p.Kcal is { } kcal ? new(Math.Round(kcal / KcalPerMj * mgPerMj, 1, MidpointRounding.AwayFromZero), source) : null;

    private static Bound? PerKg(ReferenceProfile p, decimal mgPerKg) =>
        p.WeightKg is { } kg ? new(Math.Round((decimal)kg * mgPerKg / 1000m, 2, MidpointRounding.AwayFromZero), "WHO, mg per kg") : null;
}

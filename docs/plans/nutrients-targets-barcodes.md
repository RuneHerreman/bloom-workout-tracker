# Nutrients, targets and barcodes

Status: step 1 built on `feature/nutrient-catalog` (PR #138), step 2 on `feature/nutrient-sources` (10 Dec 2026, without
the MacroFactor import); steps 3–5 on `feature/nutrient-breakdown` (10 Dec 2026); step 6 to do. Barcode lookup went into
the existing search (a barcode query checks your foods first) instead of a separate `GET /barcode/{code}`.

Goal: log and show every nutrient MacroFactor does (energy, macros, the carb/fat/protein breakdowns, vitamins, minerals,
water, caffeine, alcohol), each with a sensible **goal** or **limit** from the person's age, sex, weight and calorie
target, which they can change. Plus barcodes on your own foods, so a scan finds the food you made before going online.

Built in six steps (one issue/PR each), each usable on its own:

1. Nutrient catalog + storage (any nutrient on a food, an entry, a day)
2. Nutrients from Open Food Facts and USDA
3. Day breakdown screen (no targets yet)
4. Targets: defaults from reference values, your own overrides
5. Barcodes on your own foods
6. Food basics: per 100 ml, favourites

---

## 1. Where we are

| Today | Where | Problem |
|---|---|---|
| `Nutrients` value object: kcal, protein, carbs, fat, fibre? | `Domain/Nutrition/ValueObjects/Nutrients.cs` | Fixed fields: every new nutrient means a column, a property, a migration, an API change |
| Stored as owned columns (`NutrientColumns.Map`), entries as JSON | `FoodConfiguration`, `FoodDayConfiguration` | Fine for macros; wrong place for 50 optional values |
| `DailyTargets`: dated kcal/protein/carbs/fat | `NutritionTargets` aggregate | Only macros; no limits (sodium, saturated fat) |
| Barcode only as `ExternalId` of an Open Food Facts copy | `Food.ExternalId`, `NutritionInput.Barcode` | Your own foods can't have a barcode; one barcode per food |
| Profile: birth date, sex?, height, weight trend | `User`, body log | Enough for reference values |

---

## 2. The model

### 2.1 Nutrient catalog (Domain, code, not a table)

One list in code defines every nutrient Bloom knows. A table would buy nothing: the list changes with code (mapping,
reference values, UI order), and code keeps it testable.

```csharp
// Domain/Nutrition/Nutrient.cs
public sealed record Nutrient(NutrientKey Key, string Name, NutrientUnit Unit, NutrientGroup Group, int Order, NutrientKey? Parent = null);
public readonly record struct NutrientKey(string Value);          // "vitamin_c", stable, snake_case, never renamed
public enum NutrientUnit { Kcal, G, Mg, Ug }                      // µg for B12, D, K, A (RAE), folate (DFE), selenium
public enum NutrientGroup { Energy, Carbs, Fat, Protein, Vitamins, Minerals, Other }

public static class NutrientCatalog { public static readonly IReadOnlyList<Nutrient> All = [...]; public static Nutrient? Find(NutrientKey key); }
```

`Parent` gives the breakdown tree the screenshots show (fibre, starch, sugars → carbs; added sugars → sugars;
saturated, mono, poly, trans → fat; omega-3/6 → poly; amino acids → protein). The UI indents by it; nothing is summed
by it (labels don't add up).

The list (MacroFactor's, ~50):

| Group | Keys |
|---|---|
| Energy | `energy` (kcal) |
| Carbs | `carbs`, `fibre`, `starch`, `sugars`, `added_sugars`, `sugar_alcohols`, *net carbs = carbs − fibre, derived, not stored* |
| Fat | `fat`, `saturated`, `monounsaturated`, `polyunsaturated`, `omega_3`, `omega_3_ala`, `omega_3_epa`, `omega_3_dha`, `omega_6`, `trans`, `cholesterol` |
| Protein | `protein`, `cystine`, `histidine`, `isoleucine`, `leucine`, `lysine`, `methionine`, `phenylalanine`, `threonine`, `tryptophan`, `tyrosine`, `valine` |
| Vitamins | `vitamin_a`, `b1_thiamine`, `b2_riboflavin`, `b3_niacin`, `b5_pantothenic`, `b6`, `b12`, `folate`, `vitamin_c`, `vitamin_d`, `vitamin_e`, `vitamin_k` |
| Minerals | `calcium`, `copper`, `iron`, `magnesium`, `manganese`, `phosphorus`, `potassium`, `selenium`, `sodium`, `zinc` |
| Other | `water`, `caffeine`, `alcohol` |

Salt on EU labels is entered as salt and stored as sodium (÷ 2.5); the form offers both.

### 2.2 `NutrientProfile` replaces `Nutrients`

```csharp
public record NutrientProfile : ValueObject
{
    public decimal Kcal { get; }  public decimal ProteinG { get; }  public decimal CarbsG { get; }  public decimal FatG { get; }
    public IReadOnlyDictionary<NutrientKey, decimal> Other { get; }   // sparse: missing = unknown, never 0
    public decimal? this[NutrientKey key];                             // energy/macros or Other, null when unknown
    public NutrientProfile Scale(decimal factor);
    public NutrientProfile Plus(NutrientProfile other);                // unknown + known = known (the known part)
}
```

- The four core values stay **required** and keep their columns: every query, the expenditure maths, the week strip
  and the check-in use them, and they're indexed/summed in SQL.
- Everything else is optional, in one `jsonb` column (`Nutrients`) next to them. Validation per key: unit-aware
  maxima (e.g. ≤ 100 g per 100 g, ≤ 100 000 mg), key must be in the catalog (unknown key → `InvalidNutritionException`,
  400).
- **Unknown is not zero.** A day's total for vitamin C is the sum of the foods that *have* it, plus a coverage
  figure (below). This is the honest version of MacroFactor's numbers.
- Fibre stays a field of its own (built that way: it's on every label, and moving it would touch the expenditure,
  import and USDA code for nothing). The catalog marks energy, protein, carbs, fat and fibre as **core**; only the rest
  goes in the map, called `Other` in code and on the API.
- Entries keep snapshotting the profile at log time (as today), so editing a food never rewrites history.
- Recipes: per-100 g profile from ingredients, as now, per key; a key is known when every ingredient with weight
  knows it, else it's the partial sum and marked incomplete (coverage again).

### 2.3 Coverage

For a day (or a recipe), per nutrient: `known kcal / total kcal` of the entries that contributed. Returned next to
the totals. The UI greys a value below ~80 % coverage ("from 3 of 5 foods"). Without it, a day of mostly manual foods
would look iron-deficient when it simply isn't logged.

### 2.4 Targets

Each nutrient can have a **goal** (minimum: aim for at least), a **limit** (maximum: stay under), both (a range), or
nothing. The macro targets stay where they are (`DailyTargets`, check-in maths); this adds the rest.

```csharp
public sealed record NutrientTarget(NutrientKey Key, decimal? Min, decimal? Max, TargetSource Source, string? Basis);
public enum TargetSource { Reference, Custom, Off }
```

- **Reference values are computed, not stored**: a pure module `Application/Nutrition/NutrientReference.cs` takes age,
  sex, body weight (trend), the day's kcal target and returns a target per nutrient with its basis ("EFSA PRI, men
  18–64" or "US RDA, no EFSA value"). So a birthday, a new weight or a new calorie target updates them with no job and
  no migration.
- **EFSA first, US where EFSA has a gap** (decided 9 Dec 2026). Per nutrient and per bound (min and max separately):
  1. EFSA DRV (PRI, else AI) for the minimum; EFSA UL (or "safe level of intake") for the maximum.
  2. No EFSA value for that bound → the US value (RDA, else AI; UL; Dietary Guidelines limits).
  3. Neither gives a number ("as low as possible": trans fat) → WHO (trans < 1 % kcal), else no target, shown as info.
  
  The source is part of each row in the table and shows in the UI's basis line, so it's always clear where a number
  came from. Expected fills from the US: amino acids, most upper limits EFSA didn't set, a number for saturated fat
  and added sugars where EFSA says "as low as possible" (< 10 % kcal), cholesterol (info only).
  - Fixed per age/sex band: vitamins, minerals, fibre, water (EFSA bands: 18–24/25–50/51–64/65+, varying per nutrient;
    the table stores each nutrient's own bands).
  - Per kcal: saturated fat and added sugars (max), trans fat (max).
  - Per kg: essential amino acids (US/WHO mg/kg).
  - Each row cites its source document (EFSA DRV Finder, NASEM DRI tables) in a code comment.
  - Without sex: the lower of the two bands for minimums, the lower for limits; the UI says "set your sex for
    exact targets" once.
  - Pregnancy/lactation: out of scope.
- **Overrides are stored** in `DailyTargets` (already a dated JSON history): `Nutrients: [{key, min, max, off}]`.
  "From this day on" works exactly like the macros, so past days keep the targets they had.
- `NutrientReference` is a table of numbers with a test per band (`NutrientReferenceTests`), plus a fixture so the
  frontend never computes its own.


### 2.5 Barcodes

```csharp
public sealed record Barcode : ValueObject { public string Gtin { get; } public static Barcode Create(string digits); }
// Food: IReadOnlyList<Barcode> Barcodes; AddBarcode(Barcode); RemoveBarcode(Barcode)
```

- Normalised to GTIN-14 (left-padded), check digit verified for 8/12/13/14 digits; shorter codes (6–7, store-internal)
  are kept as typed. Max 10 per food (multipacks, a new label).
- Unique per user: unique index `(UserId, Gtin)` on a `FoodBarcodes` table. Adding a barcode another food of yours has
  moves it (with a 409 asking first, from the UI).
- **Lookup order** for a scan: your foods → Open Food Facts (cached, as now). A product saved from Open Food Facts gets
  its code as a barcode (migration copies `ExternalId` for `FoodSource.OpenFoodFacts`).
- Port unchanged (`IFoodDatabase.ByBarcode`); own-first lives in the use case, with an `IFoodRepository.ByBarcode`.

### 2.6 Food basics (from the create-food screenshots)

- `Food.Unit`: `Grams` | `Millilitres`; values are per 100 of that unit, servings are in that unit. No density
  conversion (MacroFactor doesn't either). Logging in ml works like grams.
- `Food.Favourite` (the ♥ in the library), `SetFavourite(bool)`.
- `Icon`, `CreatedAt`, `UpdatedAt`: done (uncommitted work on main).
- Photos of the packaging: out of scope.

---

## 3. Sources

| Source | Today | Adds |
|---|---|---|
| Open Food Facts | `energy-kcal_100g`, `proteins_100g`, `carbohydrates_100g`, `fat_100g`, `fiber_100g` | A map `OffNutrients` from OFF keys (`saturated-fat_100g`, `sugars_100g`, `salt_100g`/`sodium_100g`, `vitamin-c_100g`, `calcium_100g`, `caffeine_100g`, `alcohol_100g`, …) to catalog keys with unit conversion (OFF gives g; ×1000 to mg). Test with real product JSON fixtures. |
| USDA FDC | macros + fibre via `FdcDataset` | A map from FDC nutrient numbers (1003 protein, 1162 vitamin C, 1087 calcium, 1258 saturated, 1235 added sugars, amino acids 1210–1232, …). `GenericFoods` gets the same `Nutrients jsonb`; rerun `import-generic-foods`. |
| MacroFactor import | totals only | Its export has micronutrient columns per food: map them the same way (optional, after step 2). |
| Manual | the form | "More nutrients" section, grouped as the catalog, only filled fields sent. |

`FoodCandidateNutrients` becomes macros + `IReadOnlyDictionary<NutrientKey, decimal>`. Mapping lives in each adapter
(the domain never sees an OFF key).

---

## 4. API

| Endpoint | Change |
|---|---|
| `GET /api/food/nutrients` | **new**: the catalog (key, name, unit, group, parent, order). The frontend renders forms and breakdowns from it, so a new nutrient needs no frontend change. |
| `POST/PUT /api/food/foods` | body `per100: { kcal, proteinG, carbsG, fatG, nutrients: { "fibre": 3, "vitamin_c": 12 } }`, `unit`, `barcodes: []`, `favourite`. `fibreG` removed. |
| `GET /api/food/days/{date}` | totals get `nutrients` + `coverage` maps; each entry its `nutrients`. |
| `GET /api/food/days?from=&days=` | unchanged (macros only, stays light). |
| `GET /api/food/nutrient-targets?date=` | **new**: resolved target per nutrient: `{ key, min, max, source, basis }`. |
| `PUT /api/food/nutrient-targets` | **new**: overrides `{ from, nutrients: [{ key, min, max, off }] }`; empty list resets to reference. |
| `GET /api/food/nutrients/summary?from=&to=` | **new, step 3**: average per day per nutrient over a range, with coverage (the "this week" breakdown). |
| `GET /api/food/barcode/{code}` | **new**: `{ food }` (yours) or `{ candidate }` (Open Food Facts) or 404. Search with a barcode keeps working and calls the same use case. |

Validation: keys checked against the catalog in the use case (`NutritionInput.Nutrients`), not with DataAnnotations
(a dictionary can't carry them).

---

## 5. Settings (feature toggles)

| Setting | Kind | Default | Off means |
|---|---|---|---|
| `feedback.nutrientTargets` | feedback | on | No goals/limits shown; breakdown shows amounts only. |
| `loggingAids.detailedNutrients` | logging aid | on | Food form shows only energy + macros; stored values stay. |

Nutrition module off hides everything, as now.

---

## 6. Steps

1. **Catalog + `NutrientProfile` + storage.** Domain types, `jsonb` column on `Foods`, entries, saved meals,
   `GenericFoods`; fibre migration; API maps; `GET /nutrients`; food form "More nutrients". Tests: profile maths
   (scale, plus with unknowns, coverage), catalog keys unique and stable (a snapshot test, so renaming a key fails),
   round-trip integration test.
2. **Sources.** OFF + FDC maps with fixtures; reimport generic foods; recipe nutrients per key.
3. **Breakdown screen.** Day breakdown (the plate's carb breakdown, extended to every group) and the range summary.
4. **Targets.** `NutrientReference` + overrides in `DailyTargets` + endpoints + bars with goal/limit in the
   breakdown + the "Nutrient targets" settings screen.
5. **Barcodes.** `Barcode` value object, `FoodBarcodes` table, own-first lookup, barcode field in the create-food
   wizard (step 1, "Scan or type"), migration from `ExternalId`.
6. **Basics.** `Unit` (100 ml), favourites + the ♥ library filter.

Steps 1 → 2 → 3 → 4 depend on each other; 5 and 6 can go any time after 1 (5 doesn't even need 1).

## 7. Out of scope

Packaging photos and label OCR, pregnancy/lactation targets, supplements as their own type, glycaemic index,
nutrient-based food suggestions ("foods high in iron"; easy later from the same data).

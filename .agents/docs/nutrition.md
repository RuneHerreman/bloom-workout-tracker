# Nutrition: expenditure estimate

Read this when you touch the food log, food search, weigh-ins or the expenditure estimate.

## Expenditure estimate **(tested: `ExpenditureTests`, `ExpenditureUseCaseTests`, `WeightTrendTests`, `bodyMath.test.ts`)**
- The maths is one pure module, `Application/Nutrition/Expenditure.cs`: formula start (the macro calculator's numbers),
  then each day a blend toward intake − weight slope × 7700 over 21 days, capped at 50 kcal/day. After a lasting
  change in intake of 300 kcal or more it goes back to the estimate before it and skips 8 days of water weight (`WaterSettling`). Only **complete** food
  days count. The weight trend is `Application/Body/WeightTrend.cs`, a port of `bodyMath.ts`; both run
  `tests/Fixtures/weight-trend.json` (generated from the TypeScript), so the chart and the estimate can't drift apart.
- Every path that changes a food day or a weigh-in calls `ExpenditureSync.MarkStale(uow, userId)` before it commits;
  `RecalculateExpenditure` (an `IScheduledJob`, toggle-aware) stores the daily estimates for stale users and nightly.
  `GET /api/food/expenditure` works it out on the spot with the same maths and never writes.

## Energy balance **(tested: `EnergyBurnTests`, `GetEnergyBalanceTests`, `e2e/food.spec.ts`)**
- What each day burned against what was eaten (#260), on `/insights/energy-balance`, the dashboard card and its index
  tile; `GET /api/food/energy-balance?today=&date=&weeks=` (`GetEnergyBalance`), computed on read, off with
  `feedback.energyBalance` or Nutrition.
- Pure maths in `Application/Nutrition/EnergyBurn.cs`: resting energy + 10 % of intake + activity. A wearable's active
  calories win and hold the workouts, unless the logged workouts alone add up to more (the wearable missed them); else
  steps plus each workout, a run's or walk's steps taken off the count. A workout uses, in order: the kcal its device or
  app recorded (less resting energy for that time), Keytel with heart rate, else MET, which follows speed for running,
  walking, hiking and cycling when distance and time are known (walks and hikes add the climb from the file). With a medium or high quality estimate (and `feedback.expenditureEstimate` on), each week's
  days are shifted so their 21-day average over complete days matches it. Today and incomplete days get no balance.

## Goal and weekly check-in **(tested: `CheckInMathTests`, `WeeklyCheckInTests`, `CheckInApiTests`, `e2e/food.spec.ts`)**
- `NutritionTargets` keeps a dated **history** (`DailyTargets`, JSON column): every set applies from a day on and
  replaces anything from that day or later; `On(date)` is what a day shows. Clients send their date (`from`), so
  earlier days keep their targets. Targets from before #111 were migrated with `From = 0001-01-01`.
- The suggestion is pure maths in `Application/Nutrition/CheckInMath.cs`: expenditure ± rate × weight × 7700 / 7, held
  to ±150 kcal of the current target unless the goal changed since the last check-in (`NutritionGoal.GoalChangedAt`),
  never under resting energy × 1.1 (the macro calculator's floor; it wins over the limit). Balanced macros match
  `macroTargets` in `bodyMath.ts`.
- **More on training days** (#130, tested: `TrainingDayTargetsTests`): the goal's `TrainingShiftPct` (0 = same every day) is
  stored with each `DailyTargets` plus the training days per week it was set with (last 4 weeks), so it is dated like the rest.
  Stored calories stay the **weekly average** (check-ins and editing use it); reads go through `TrainingDayTargets.ForDays`, which
  asks `ITrainingDaysQuery` whether a day has a logged workout (UTC day). The split is recalculated on accept, manual targets
  and a changed shift. Rest days keep at least 75% of the average; the shift shrinks if it would take more. Bloom has no
  dated workout plan yet, so a planned day only counts once its workout is logged.
- `RunWeeklyCheckIns` (`IScheduledJob`, hourly, UTC weekday) makes one `CheckIn` per user and week (unique index on
  `UserId, WeekStart`); "check in now" (`POST /api/food/check-in`) shares `CheckIns.Prepare`. The email goes out after
  the check-in is committed; email or `App:BaseUrl` missing only logs a warning.

## Food from health sources **(tested: `GoogleHealthUseCaseTests` "Food", `GoogleHealthApiClientTests` "Food")**
- `HealthData.Nutrition` (part of `All`): `IHealthDataSource.GetNutrition` reads what any app logged (MacroFactor →
  Health Connect → Google Health's `nutrition-log`). `HealthDataImporter.ImportNutrition` puts it in the food log like the
  MacroFactor export: imported entries per local day (`FoodDay.ReplaceImported`), a day with food logged in Bloom is left
  alone, an unchanged day isn't rewritten. Only while Nutrition is on; a refused read (no nutrition consent) logs and skips.
- Google's nutrition scope is in `OptionalScopes`: asked for, not required, so connections made before keep working;
  connecting again grants it. `nutrition-log` is a session type like `exercise`: filter on `interval.civil_start_time` (local
  date), Google answers 400 to `start_time`. Nutrients arrive in grams and are converted to the catalog's units (`NutrientKeys`).
- A food deleted at the source stays in Bloom (only days with records are replaced).

## MacroFactor import **(tested: `MacroFactorImportTests`, `MacroFactorImportApiTests`, `macroFactorImport.test.ts`, `e2e/macrofactor.spec.ts`)**
- The browser reads the export (`export/macroFactorImport.ts`): the **food log** (one row per food; dates are Excel
  serials, times day fractions, the first header cell starts with a BOM stored as text) and the **quick export** (a row
  per day with weight and expenditure; its layout is matched by header keywords). MacroFactor is detected before the
  body-table check, because `Serving Weight (g)` looks like a weight log. Opened from the food page as
  `/import?from=macrofactor`, the file must be a MacroFactor export and the error names the expected columns.
- `POST /api/food/import/macrofactor` (`ImportMacroFactor`) refuses with 409 when Nutrition is off. Each food becomes an
  **imported** `FoodEntry` (a quick add with its time, totals and amount for display). A re-import replaces a day's
  imported entries (`FoodDay.ReplaceImported`); a day with entries logged in Bloom is skipped, never mixed.
- Weigh-ins get source `MacroFactor` and are updated on re-import; other sources win. MacroFactor's expenditure goes in
  `ExpenditureHistory.Imported`, apart from Bloom's estimate. The estimate starts from it (the first
  day's value or the latest within 14 days before, else the formula; quality `Imported` until own data moves it) and
  the energy chart draws it as a dashed line.
- One `ImportBatch` per import records the food entry ids and food/expenditure dates, so `UndoImportBatch` removes
  exactly what it added.

## Food timeline **(tested: `FoodTimelineTests`, `UserPreferencesTests`, `timeline.test.ts`, `e2e/food.spec.ts`)**
- Every `FoodEntry` has a `LoggedAt` (UTC). Logging, updating and saved meals take an optional `LoggedAt`; it must fall on
  the entry's day (`FoodDay.IsTimeOnDay`: within 26 h of noon UTC, so every time zone fits), else
  `InvalidNutritionException`. Changing only the time moves the entry (`FoodDay.MoveTo`). Copies keep their time of
  day, shifted to the target day.
- The food page shows the day hour by hour (`food/timeline.ts`): the waking hours from the settings
  (`loggingAids.foodTimelineFrom`/`To`, default 06–23; from < to) always, other hours only when food was eaten then.
  Hours are local to the browser.
- `GET /api/food/days?from=&days=` (`GetFoodDays`, at most 42 days) feeds the week strip: each day's totals against
  the targets that applied.
- `GET /api/food/recent?at=` ranks foods eaten within 90 minutes of that time of day first ("Picks for HH:00"), with
  the amount from those times; the window wraps past midnight. Within that, recent days count more (`Habit`, half after 14 days).
- Quick adds you repeat count too (`QuickFoods`: one "food" per name, notes in brackets ignored, from 2 days on). They have no id
  in the database: `source` is `"QuickAdd"` and the client logs them as a quick add again. Only the web endpoints ask for them
  (`QuickAdds: true`); every other caller of `GetRecentFoods` looks foods up by id.
- The sheet asks for its picks, usual meals and suggestions together (`getPicks`), and the food page asks ahead, so they're
  there on the first tap and nothing pops in later.
  The list shows ten; the rest of the answer gives last time's portion and count when a food is picked another way.
- "New portion…" in the amount step (`NewPortionFields`) adds a portion to your copy of the food through `PUT /api/food/foods/{id}`;
  recipes don't have it (their portions come from the ingredients).
- Adding goes through a plate: foods are collected, then logged together at the time picked. Over target only fills
  the bars and rings: no red.
- The dashboard's "Today's food" card is hidden when Nutrition is off.

## Recipe and meal editor **(tested: `RecipeAndMealEditorTests`, `FasterLoggingApiTests`, `editorRows.test.ts`, `recipeShare.test.ts`, `e2e/food.spec.ts`)**
- One editor for both (`RecipeEditor.tsx`), a step of the add sheet and never a page of its own: the plate stays, and saving
  returns to the library. Leaving with changes asks first. Its food search is a second `AddFoodDialog` with `picker` (no plate,
  nothing logged). `/food?library=recipes|meals&edit=<id>|new` opens it; `/food/recipes/:id` and `/food/meals/:id` lead there.
- An opened recipe shows its steps right under the calories, to cook from.
- Sharing a recipe works like a template or program: a `bloom.recipe` JSON file (`recipeShare.ts`) through the share sheet or as
  a download, with its foods in it and no ids of yours. Importing fills the editor; its foods are saved with the recipe
  (`recipeDraft.ts`), and one you already have is used instead. Importing from a web page was tried and dropped (#414).
- A recipe is a `Food` (description, steps, portion per ingredient); a saved meal is changed with
  `PUT /api/food/saved-meals/{id}`, where `keep: n` leaves the nth item as it was (quick adds, deleted foods).
  A recipe keeps an ingredient whose food was deleted with the values it had.

## Shopping list **(tested: `GetShoppingListTests`, `shoppingTicks.test.ts`)**
- `/food/shopping`: food logged ahead of now for the next 3, 7 or 14 days, the same food added up and recipes as their
  ingredients. Water is left out. Kept offline.
- Ticks live on the device and cover the amount ticked: plan more and it's open again, and they end after the last day it was for.

## The day on screen
- `useToday` moves the page to the new day after midnight and reads it again after a while away. It waits while a dialog is open.

## Food search and generic foods **(tested: `FoodSearchTests`, `FuzzyWordsTests`, `foodSearch.test.ts`, `GenericFoodSearchTests`, `CombinedFoodDatabaseTests`, `FdcDatasetTests`, `GenericFoodsTests`, `e2e/food.spec.ts`)**
- `IFoodDatabase` is one port with three adapters, composed in `Main/Modules/GenericFoods`: `CombinedFoodDatabase` over
  `GenericFoodDatabase` (the local `GenericFoods` table) and the cached Open Food Facts client. A plain query lists
  generic foods first (at most half the list), then products; a query that contains a whole brand of the products
  found ("yoplait skyr") lists the products first, unless that "brand" is just a food's name, in the language typed too ("Milk", "Appel"). A barcode finds your own food with it first; only an unknown one
  goes to Open Food Facts.
- `GET /api/food/search?local=true` leaves Open Food Facts out: your own and generic foods, at once. The sheet asks for that first
  and for everything once typing pauses.
- Tapping a product doesn't save it. It's saved to your foods when it goes on the plate, is logged, edited or picked for a recipe.
- Open Food Facts down: the generic matches still come back with `FoodSearchResult.Incomplete`, which the use case turns
  into `OnlineUnavailable`; only when nothing generic matched does it throw as before.
- The table is reference data, not a domain aggregate. `import-generic-foods <zip|json>...` (`GenericFoodImporter`,
  `FdcDataset`) fills it from USDA FoodData Central downloads, never called live per search. It's seed data: `GenericFoodSeeder` (a hosted service, `GenericFoods:Seed`, off in tests and e2e) downloads every file in `GenericFoods:Sources` that `GenericFoodImports` doesn't list (all of them when the table is empty) and streams it in (`FdcDataset.Stream`, batches of 1000; SR Legacy is 205 MB of JSON and the API runs in 512 MB). Kcal falls back to the Atwater values
  (Foundation Foods often has no published kcal); RACC portions are skipped. Ids are `usda:<fdcId>`, saved as the
  copy's `ExternalId` with `FoodSource.Generic`, so saving twice reuses the copy. Ranking (`GenericFoodDatabase.Rank`):
  whole words (plurals too) before prefixes, plain before ALL-CAPS restaurant/brand entries, the word leading the name
  (or after a USDA category like "Fish,") before later, raw before prepared. Another food named after it comes later ("Chicken egg", "Milk chocolate": `AnotherFood`), and so
  do offal and unusual kinds. Foods without calories or a macro are never listed (`WithValues`). For a few words the plain name is the wrong food ("coffee" = the grounds): `Usual` lists what is meant. A word only found inside another ("kip" in "skipjack") doesn't match.
- The words as typed are matched with `ILIKE '%word%'` on `Name` or `LocalName`; both have a `pg_trgm` GIN index (#273,
  tested: `GenericFoodsTests`). The extension is only for those indexes.
- **Forgiving search**: only when the words as typed find nothing, own and generic foods are matched with typos
  (`FuzzyWords`, in memory; no `pg_trgm`), ranked like the words that were probably meant. In the sheet your foods are
  ordered whole word, prefix, inside, typo, then by what you usually eat (`food/foodSearch.ts`); typo-only guesses you
  never logged go after the databases' results, and generic typo guesses after Open Food Facts' products. The last answer stays on screen while the next loads.
- **One result per food** (`FoodIdentity`, Application; tested: `FoodIdentityTests`, `OffResultsTests`): same name and
  brand is the same food whatever its calories; pack sizes, capitals, accents and word order don't count. `OffResults`
  keeps the complete, local, most scanned Open Food Facts record; `GenericFoodDatabase` lists a USDA name once;
  `SearchFoods` hides the duplicates of products you saved. A barcode is never filtered.
- **Nothing empty or impossible** (`LabelCheck.Usable`): a search leaves out foods without calories or a macro, more than 100 g of
  macros in 100 g, and products with only zeros that aren't a drink, sweetener or seasoning. A barcode still finds them.
- **Wrong labels** (`LabelCheck`, tested: `LabelCheckTests`): Open Food Facts calories that can't fit their macros are left
  out of a search; a scan still finds them, with `Complete = false` so the form asks to check. kJ typed as kcal is
  corrected. Only clear contradictions: alcohol, sweeteners and fibre are allowed for, and USDA foods aren't judged.
- **Belgium and the EU first**: `OpenFoodFacts:HomeCountry` (default `en:belgium`) and `NearbyCountries` boost the query
  (`OpenFoodFactsClient.NearFirst`; the search index calls the field `countries`, not `countries_tags`); among equally
  good matches, products only sold outside Europe come last. Dutch, French and British words become USDA's in
  `EuropeanFoodWords` (leave out words that are another food in English).
- **Your countries** (`loggingAids.foodCountries`, Preferences → Food → Products from; at most `FoodRegions.MaxPicked`, none = the server's): replace
  `HomeCountry`, with their neighbours after them. One keeps the tag's own score; several each get a fixed one and a product counts
  once, or the country with the fewest products would win. Search-a-licious ignores a boost on a group: put it on the term.
- **Survey foods (FNDDS)** (#277, tested: `FdcDatasetTests`): the third download in `GenericFoods:Sources` (the 2024-10 survey
  file, 4 MB zipped) adds ready-made drinks and dishes ("Coffee, Latte", "Cappuccino", "Cheese sandwich, American cheese, on
  white bread"). They are `GenericFood`s with the usual `usda:<fdcId>` id (meal ideas already store ids that way) and dataset
  "FNDDS". For search `FdcDataset.Map` leaves out the "NS as to" variants, drops ", NFS" and reads the survey's own
  portion text ("1 cup (8 fl oz)" → "1 cup"; weights, volumes and "Quantity not specified" are skipped); `forMeals: true`
  (meal ideas) keeps every food as it was. There is no plain "coffee with milk" in the survey, so `EuropeanFoodWords` maps
  "koffie (met) melk", "koffie verkeerd", "café au lait" to the latte and "boterham met kaas" to the cheese sandwich.
- **NEVO-online 2025/9.0** (tested: `NevoDatasetTests`, `GenericFoodsTests`): the Dutch table, 2,275 foods per 100 g (the 53 per 100 ml are
  left out). CC BY 4.0 since 11 Dec 2026 (before that it could only be used unchanged, so it wasn't included); credit
  "NEVO-online version 2025/9.0, RIVM". `NevoDataset` reads the CSV in the zip and turns "Kool bloem- rauw" into "Bloemkool rauw";
  `GenericFood.Synonyms` holds its other names. For someone using Bloom in Dutch (or when nothing else matches) `DutchNames` matches those names,
  plurals included: exactly the food typed goes first, a kind of it ("Room zure" for "room") after the plain food of another table.
  It has no portions, so they're borrowed from the matching USDA food and marked "≈".
- **BLS 4.0 and Ciqual 2025** (#275, #276; tested: `BlsDatasetTests`, `CiqualDatasetTests`, `GenericFoodsTests`): two more downloads in
  `GenericFoods:Sources`, imported by the same seeder (`GenericFoodImporter` picks the reader by file: `.7z` → Ciqual, a zip holding
  an Excel file → BLS, else USDA). Ids are `bls:<code>` (letters and digits, e.g. `bls:M713500`) and `ciqual:<code>`; datasets "BLS"
  and "Ciqual". `Name` is the English name; `GenericFood.LocalName` is the dataset's own (German / French), so search matches both
  (`GenericFoodDatabase.WithEvery`, ranked on the best of the two) and a user in that language sees it (`NameIn`). The same food in two
  datasets is listed once because search already keeps one food per `FoodIdentity` core (same words in the name; BLS wins a tie as `bls:` sorts first).
  - **Licences, checked 18 Dec 2026.** BLS: CC BY 4.0, "the Max Rubner-Institut is to be named as publisher" (blsdb.de/download; the
    FAQ says "free of licence barriers", app development included); cite as Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS),
    Version 4.0, DOI 10.25826/Data20251217-134202-0. Ciqual: Open Licence (Etalab); reuse needs the data unaltered, its sense not
    distorted, and the source and version date named: "Anses. 2025. Ciqual French food composition table" (ciqual.anses.fr, Download).
    Neither file is in the repo; the server downloads them. The food picker shows this credit under the generic foods (`dataCredit`).
  - BLS: `BLS_4_0_Daten_2025_DE.xlsx` inside the zip, 7,140 foods, one row each, 3 columns per nutrient (value, origin, reference);
    `XlsxSheet` streams the 100 MB sheet XML (shared strings read up front). `BlsNutrients` maps codes; B6, copper and manganese are
    µg in BLS and mg in the catalog. Ciqual: `alim_`, `const_`, `compo_` XML (the last is 69 MB, streamed with `XmlReader`); amounts use
    decimal commas, "traces" = 0, "< x" = x/2, "-" = unknown. `CiqualNutrients` maps constituent codes. Kcal is the EU-regulation value.
  - Neither dataset lists portions; `TypicalPortions` estimates by the English name as for any food.

## One water **(tested: `OneWaterTests`, `McpCoachToolsTests`)**
- Plain drinking water (still, sparkling, tap, mineral; nl/fr/de/en) is one food, "Water" (`DrinkingWater`, id `bloom:1`, because the save endpoint only takes ids like `usda:173944`,
  a generic food with 100 g water per 100 g, 0 kcal, portions glass/bottle/sip). With Nutrition and Water tracking on, `SearchFoods`
  puts it first for a water query and hides the variants (`DrinkingWater.IsVariant`: every word must be a water or "kind" word, so
  flavoured water, "water chestnuts" and coconut water stay normal foods). Off, search is unchanged. Variants already logged stay.
- Logging it makes a normal `FoodEntry` with `IsWater` (set from the food, not the name). The day's water is `FoodDay.WaterMl`, the
  sum of those entries' `water` nutrient (1 g = 1 ml); other foods' water content never counts. Editing or deleting the entry
  changes the total. `GetWaterDay` adds the old `WaterDay` total (set by the former water card), which stays read-only.
- `POST /api/food/days/{date}/water` and MCP `log_water` (`LogWater`) add ml as a Water entry; they no longer set a total.
  The food page has no water card; the goal is `loggingAids.waterGoalMl`.

## Portions and pieces **(tested: `OffServingsTests`, `TypicalPortionsTests`, `foodMath.test.ts`)**
- Every food can be logged in pieces (#277); grams (ml) always stay in the unit picker. A portion comes from, in this order:
  the source (USDA's `foodPortions`; Open Food Facts' label), then `GenericFoods/TypicalPortions` (a small table: food
  words in USDA's English → named piece and grams), then the person: with no portion at all the picker offers "piece"
  and asks once what one weighs (saved on their copy through `PUT /api/food/foods/{id}`).
- `OpenFoodFacts/OffServings` reads the label: `serving_size` ("1 wrap (62 g)", "2 tranches (40 g)" = 20 g each),
  `quantity` ("6 x 62 g", "370 g / 6 wraps"). The crowd-entered `serving_quantity` is only believed when it isn't 100 g
  without serving text, isn't bigger than the pack (`product_quantity`) and is within 4x of the typical table. A serving
  is always named: "1 serving (30 g)", never a bare "serving".
- Estimates from the table are named "≈ 1 wrap" (the mark is part of the name, so it shows everywhere). A generic food
  keeps its USDA portions and gets an estimate only for a unit USDA has none of ("slice", "cherry tomato").
- Portion names are shown through `t()` (`servingLabel` in `foodMath.ts`: "≈ 6 × cherry tomato"); add a line to the
  locales when you add a piece to the table.

## Languages **(tested: `EuropeanFoodWordsTests`)**
- The app language reaches search and describe as `Accept-Language` (not a query parameter, so the API contract is
  unchanged); `WebApi/AppLanguage` turns it into "nl" / "fr" / "de" / "en". `EuropeanFoodWords.ToUsda(query, language)`
  reads one table for all languages, plus per-language words (`ByLanguage`) for a word that is another food elsewhere
  ("paprika": bell pepper in nl/de, the spice in en/fr; "thé" is tea in fr only). A duplicate word keeps the first row.
- Plurals: the table lists the common ones; one that isn't listed ("kippen", "poulets", "boterhammen") is read as its
  singular, only for nl/fr/de and only when the singular is a known word (`SingularOf`), so English words like "pains" never
  turn into bread. `TypicalPortions` matches a product's name through the same words ("Radijzen" → radish), and
  `OffServings.Plurals` singularises the words labels count in ("2 Scheiben" → "1 scheibe").
- A few Dutch compounds are split when the whole word isn't listed (`Heads`: filet, tomaat/tomaten, kaas, melk, brood, sla,
  yoghurt): the last part is the food, the first part must be a known word. No general compound splitter.

## Describe a meal **(tested: `ParseMealTextTests`, `MealRankTests`, `GenericFoodsTests`)**
- `ParseMealText` matches saved meals, recent foods and own foods first; only a part none of them match asks `IGenericFoods`
  (USDA only, never Open Food Facts or a typo guess) for names that lead with every word. `GenericFoodDatabase.MealRank`
  prefers the plain food as eaten: meat, grains and pulses cooked, the rest raw.
- "A with B" ("koffie met melk", "boterham met kaas"): the parser gives the first part `With` = both names; the whole is tried
  as one generic food (or one of yours) before the two apart. Size words (mini, klein, groot, petit, grand, small, large)
  move out of the name into `Size`, which picks the small or large portion. "1 tbsp"/"1 tsp" with no spoon portion is 15/5 g.
- A part nothing generic matches (a brand product like "wortelwrap") asks Open Food Facts (`IFoodDatabase`, in the person's
  countries) for its best product; it goes on the plate as a guess (`generic[0].food.source` is `OpenFoodFacts`, the
  client says "a guess: check it").
- Your own foods are matched closest first across recent and saved together (`ParseMealText.Ranked`): the same name, a name made
  only of the words written ("mini paprika" finds "Mini Paprika"), then the fewest extra words; a food adding more than two
  words isn't it. A recent snack never beats the plain food. `Others` carries the next ones of yours; the plate swaps to them
  (`OwnMatchPicker`) and `aliases.ts` remembers the pick per word on the device, so the next description puts it first.
- The Open Food Facts guess must be what was typed: every word in its name and at most one more (`PlausibleGuess`).
- `IFoodWords` (adapter `FoodWords`, over `EuropeanFoodWords.Variants`) lets search and describe find your own foods saved in
  another language ("banaan" finds "Bananas, raw", "chicken breast" finds "Kipfilet"). `FoodNames.Local` shows a generic food's
  name in the app language only when every part is known ("Bananas, raw" is "Banaan, rauw"); display only.
- The parser reads Dutch, French and German numbers to ten, "anderhalf", and plak/handvol/bakje/blik; a handful with no portion is 30 g.
- Nothing is saved while it sits on the plate: the client saves the picked generic food (`foods/from-database`) on Log or
  Save as meal, so logging such a plate needs a connection.

- **Right food, right amount**: `MealRank` follows the search's `Rank` (another food, offal, words nobody asked for, then cooked or raw).
  Without an amount written it's `TypicalPortions.Serving`, by the words asked for, never by other words in the name.
- `EuropeanFoodWords` is still needed in Dutch: NEVO alone finds about 80% of 281 everyday words (no mozzarella, spaghetti, biefstuk), and the
  list links Dutch words to the English tables and to your own foods.

## Nutrient catalog **(tested: `NutrientCatalogTests`, `NutritionDomainTests`, `FoodLogTests`, `FoodRepositoryTests`, `e2e/food.spec.ts`)**
- Every nutrient Bloom logs is one line in `Domain/Nutrition/NutrientCatalog.cs` (key, name, unit, group, parent for the
  breakdown tree). Keys are stored with every food and entry: never rename or remove one (`NutrientCatalogTests` pins
  them); adding one is a line there plus its mapping from each food source.
- `Nutrients` keeps energy, protein, carbs, fat and fibre as fields (the **core** keys) and every other known nutrient in
  `Other` (key → amount in the catalog unit). Missing = unknown, never zero; `Plus` keeps what either side knows.
  Stored as a `jsonb` column on `Foods` and inside the entries'/ingredients' JSON (rows from before read as empty).
- The API sends the map as `other` on `NutrientsData`; unknown keys and core keys in `other` are refused (400).
  `GET /api/food/nutrients` serves the catalog; the food form draws "More nutrients" from it, behind
  `loggingAids.detailedNutrients`.
- Sources map their own names to catalog keys in their adapter: `OpenFoodFacts/OffNutrients.cs` (OFF stores `_100g`
  values in grams, alcohol in % vol; sodium from salt ÷ 2.5 when missing; values over 100 g per 100 g are dropped as
  unit typos) and `GenericFoods/FdcNutrients.cs` (FDC nutrient numbers, already in the catalog's units; omega-3 is
  ALA + EPA + DPA + DHA). `GenericFoods.Other` is `jsonb`; rerun `import-generic-foods` to fill it. The frontend sends
  a product's `other` back when saving it, so the copy keeps it. Plan for the rest (sources, breakdown, targets, barcodes):
  `docs/plans/nutrients-targets-barcodes.md`.

## Nutrient targets **(tested: `NutrientTargetsTests`, `UserPreferencesTests`, `e2e/food.spec.ts`)**
- Every nutrient but energy and the macros has a goal (min) and/or a limit (max). The reference values are **computed,
  not stored**: `Application/Nutrition/NutrientReference.cs`, EFSA first and US/WHO where EFSA has none, from age, sex,
  weight (the trend of the last 60 days, else the profile) and the calorie target. Without a sex it takes the lower of
  the two values; without calories the shares of kcal are left out. Each row says where its value comes from (`Basis`).
- Your own values are `NutrientOverride`s in `DailyTargets.Nutrients`, so they're dated like the calorie targets:
  `SetNutrients(from, …)` applies from that day on and earlier days keep theirs; setting new calorie targets carries
  them forward. An override is a min/max of your own, or `Off`. Only what differs from the reference is stored.
- `GET/PUT /api/food/nutrient-targets` (needs calorie targets first). Off with `feedback.nutrientTargets`: the bars show
  no targets and the endpoint returns null, nothing is deleted. The breakdown's bars put the goal tick at 60 % of the
  bar and a limit at its end.

## Barcodes **(tested: `BarcodeTests`, `BarcodeLookupTests`, `e2e/food.spec.ts`)**
- `Barcode` (Domain value object) keeps EAN-8, UPC-A, EAN-13 and GTIN-14 as GTIN-14 after checking the GS1 check digit,
  so a product matches however it was scanned; 6–7 digit store codes stay as typed. Shown without the padding.
- Stored in `FoodBarcodes` (FoodId, Code), at most 10 per food, none on a recipe. One food per barcode **per user** is
  enforced in the use cases (`FoodBarcodes.Set`), not by an index: a barcode on another of your foods is a 409
  (`BarcodeTakenException`) unless the request says `moveBarcodes`, which takes it off that food.
- Saving an Open Food Facts product gives the copy its barcode, unless another of your foods already has it. The
  migration copied existing products' `ExternalId` into `FoodBarcodes`.

## Meals left today **(tested: `EatingPatternTests`, `mealsLeft.test.ts`, `registry.test.ts`)**
- Pure maths in `Application/Nutrition/EatingPattern.cs`: entries less than 45 min apart are one occasion; the usual
  meals are a circular 1-D k-means over the occasions of the complete days of the last 28 (k = median occasions per day,
  each with its median kcal share). Under 7 complete days, or with **Meals per day** (`loggingAids.mealsPerDay`, 0 = Auto,
  2-6) not matching the log, the times come from the waking hours instead (3 meals: from + 1 h, midpoint, to − 4 h, 30/35/35 %).
- A meal is left until 90 min past its time, unless something was eaten within 90 min of it; what is left of today's
  (training-day aware) targets is split by share. All meals done with food left = one snack up to 400 kcal (`MaxSnackKcal`),
  above that one entry with share 0, shown as "2,450 kcal left"; nothing left = no meals.
- `GET /api/food/next-meal?date=&at=` (`GetNextMeal`): `at` is an ISO time **with the client's offset**, so every hour is
  local to the browser. Null when Nutrition or `feedback.foodSuggestions` is off (computed on read, no background work).
- Shortcut: a usual meal after midnight (00:30) counts as the start of the calendar day, so it is only "left" until 02:00.

## Food recommendations **(tested: `FoodPairsTests`, `MealFitTests`, `SuggestNextMealTests`)**
- All computed on read, all off with `feedback.foodSuggestions`. Pure maths: `FoodPairs` (eating occasions of the last
  90 days as baskets; "goes with" = support 3, confidence 0.3, lift > 1.2; usual meals = closed Apriori sets of 2-6 foods
  on 3 days) and `MealFit` (weighted error against the next meal's budget, protein heaviest).
- Suggestions are up to 3 different meals: saved, usual, recipes and ("again") what you had around this time in the last 30 days;
  at most a quarter bigger than usual, with sauces, oil and spoonfuls as they were (`FitItem.Fixed`);
  never one you only have at another time of day, nor one eaten today. Recent days count more (`Habit`).
- "To round it off" puts foods you eat with what's on the plate, or at this hour, before ones that only have the right macros.
- `GET /api/food/usual-meals`, `goes-with`, `next-meal/suggestions` (#181), `next-meal/complete` (#182).
- **Meal ideas** (`feedback.mealIdeas`, port `IMealIdeas`): `import-meal-ideas <DR1IFF.xpt> <FNDDS json|zip>` rebuilds the
  `MealIdeas` table from NHANES Individual Foods and FNDDS survey foods, offline like `import-generic-foods`. NHANES
  public-use files come under the NCHS Data User Agreement (https://www.cdc.gov/nchs/policy/data-user-agreement.html):
  statistical use only, no identifying participants. Only aggregates are stored; keep the raw files out of the repo.

## The calculators (`/calculators`)
- Macros, Fuel and 1RM are tabs on one page (`features/tool-pages`, `features/cardio-fuel`); old `/tools/...` addresses redirect.
- Nothing typed in them is saved to the profile. Under "You" someone may fill in a friend: another sex, height or date of
  birth than the profile's drops what Bloom measured (expenditure, trend, likely range) and hides "Use as my plan".
- `dayKinds` in `macroPlan.ts` mirrors `TrainingSplit`; both have tests with the same numbers.
- Fuel (`fuelPack.ts`): carbs from the gut limit, 400/500/700 ml an hour by weather, 1.25 g salt per litre. It offers the
  runs and rides of an hour or more the active program has in the next week.
- 1RM: the bar and plates are kept per device (`equipment.ts`); the strength level comes from the PR as lifted, never the estimate.
- While they load, the page stands at its final size (`tool-waiting`); `e2e/calculators.spec.ts` checks that nothing moves.

import { locale } from "../../i18n/index.ts";

/** The countries food search can favour: Open Food Facts tag and ISO code. Keep in step with `FoodRegions.cs` (#264). */
export const FOOD_REGIONS = [
    { tag: "en:australia", code: "AU" }, { tag: "en:austria", code: "AT" }, { tag: "en:belgium", code: "BE" },
    { tag: "en:canada", code: "CA" }, { tag: "en:denmark", code: "DK" }, { tag: "en:finland", code: "FI" },
    { tag: "en:france", code: "FR" }, { tag: "en:germany", code: "DE" }, { tag: "en:ireland", code: "IE" },
    { tag: "en:italy", code: "IT" }, { tag: "en:luxembourg", code: "LU" }, { tag: "en:netherlands", code: "NL" },
    { tag: "en:new-zealand", code: "NZ" }, { tag: "en:norway", code: "NO" }, { tag: "en:poland", code: "PL" },
    { tag: "en:portugal", code: "PT" }, { tag: "en:spain", code: "ES" }, { tag: "en:sweden", code: "SE" },
    { tag: "en:switzerland", code: "CH" }, { tag: "en:united-kingdom", code: "GB" }, { tag: "en:united-states", code: "US" },
] as const;

/** As many as can come first at once (`FoodRegions.MaxPicked`). */
export const MAX_FOOD_COUNTRIES = 5;

/** What none picked means: the server's default. */
export const HOME_COUNTRY = "en:belgium";

/** The country's name in the app's language. */
export const regionName = (code: string): string => new Intl.DisplayNames([locale()], { type: "region" }).of(code) ?? code;

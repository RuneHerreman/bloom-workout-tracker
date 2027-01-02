import type { DatabaseFoodBody, FoodData, ProductData } from "./types.ts";

/** A product's values as a request; only called for complete products or after the user filled in the gaps. */
export function productBody(p: ProductData): DatabaseFoodBody {
    const n = p.per100G;
    return {
        externalId: p.externalId, source: p.source, name: p.name, brand: p.brand, servings: p.servings,
        per100G: { kcal: n.kcal ?? 0, proteinG: n.proteinG ?? 0, carbsG: n.carbsG ?? 0, fatG: n.fatG ?? 0, fibreG: n.fibreG, other: n.other ?? {} },
    };
}

/** A database food before it's saved: no id yet. */
export function unsavedFood(p: ProductData): FoodData {
    const n = productBody(p).per100G;
    return { id: "", name: p.name, brand: p.brand, per100G: n, servings: p.servings, source: p.source, externalId: p.externalId, recipe: null, icon: null, barcodes: [] };
}

import {t} from "../../i18n/index.ts";

/**
 * Which names on exercises (muscle-tree muscles, then their area) each drawn muscle
 * stands for. An area tagged on its own ("Back") lights every shape in it.
 */
const GROUPS: Record<string, string[]> = {
    chest: ["Chest"],
    deltoids: [t("Front delts"), "Shoulders"],
    biceps: ["Biceps", "Arms"],
    triceps: ["Triceps", "Arms"],
    forearm: ["Forearms", "Arms"],
    abs: ["Abs", "Core"],
    obliques: ["Obliques", "Core"],
    quadriceps: ["Quads", "Legs"],
    adductors: ["Adductors", "Legs"],
    hamstring: ["Hamstrings", "Legs"],
    gluteal: ["Glutes", "Legs"],
    calves: ["Calves", "Legs"],
    trapezius: ["Traps", "Back"],
    "upper-back": ["Lats", t("Mid back"), "Back"],
    "lower-back": [t("Lower back"), "Back"],
};

/**
 * Where the back view differs: its deltoids are the rear delts. Side delts and
 * abductors have no shape of their own and show in the list only.
 */
const BACK_GROUPS: Record<string, string[]> = {
    deltoids: [t("Rear delts"), "Shoulders"],
};

export type BodySide = "front" | "back";

/** The names a drawn muscle stands for, the finest first. */
export const musclesOfShape = (slug: string, side: BodySide): string[] => (side === "back" ? BACK_GROUPS[slug] : undefined) ?? GROUPS[slug] ?? [];

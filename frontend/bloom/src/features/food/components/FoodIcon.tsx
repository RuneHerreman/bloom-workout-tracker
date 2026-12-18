import { Utensils } from "../../../components/icons/index.tsx";
import { iconFor } from "../foodIcons.ts";

/** A food's picture. Decorative: the name next to it says what it is. */
export function FoodIcon({ name, icon, size = 20 }: { name: string; icon?: string | null; size?: number }) {
    const emoji = iconFor(name, icon);
    return emoji
        ? <span className="food-icon" style={{ fontSize: `${size / 16}rem` }} aria-hidden>{emoji}</span>
        : <span className="food-icon is-plain" aria-hidden><Utensils size={size} /></span>;
}

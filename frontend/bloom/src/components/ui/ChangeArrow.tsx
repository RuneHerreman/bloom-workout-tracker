import { ArrowDown, ArrowRight, ArrowUp } from "../icons/index.tsx";

/** Up, down or flat next to a change in percent: an icon, never a text arrow. The number beside it carries the meaning. */
function ChangeArrow({ change, size = 13 }: { change: number; size?: number }) {
    const Icon = change > 0 ? ArrowUp : change < 0 ? ArrowDown : ArrowRight;
    return <Icon size={size} className="ui-inline-arrow" aria-hidden />;
}

export default ChangeArrow;

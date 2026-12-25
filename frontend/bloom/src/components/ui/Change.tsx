import { ArrowDown, ArrowRight, ArrowUp } from "../icons/index.tsx";
import "./ui.css";

/** How a number moved against last time, in percent: green up, orange down. The number itself stays black. */
function Change({ percent }: { percent: number }) {
    const Icon = percent > 0 ? ArrowUp : percent < 0 ? ArrowDown : ArrowRight;
    return (
        <span className={`ui-change${percent > 0 ? " up" : percent < 0 ? " down" : ""}`}>
            <Icon size={13} className="ui-inline-arrow" aria-hidden />{Math.abs(percent)}%
        </span>
    );
}

export default Change;

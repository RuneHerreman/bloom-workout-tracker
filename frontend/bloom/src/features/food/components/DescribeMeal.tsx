import { useState, type FormEvent } from "react";
import { MessageSquareText, Search } from "lucide-react";
import Button from "../../../components/ui/Button.tsx";
import Input from "../../../components/ui/Input.tsx";
import InlineArrow from "../../../components/ui/InlineArrow.tsx";
import type { ParsedPartData } from "../types.ts";
import { describeAmount } from "../foodMath.ts";

interface DescribeMealProps {
    /** The last description's parts, shown under the field. */
    parts: ParsedPartData[];
    onParse: (text: string) => Promise<void>;
    /** Looks a part with no match up in the search. */
    onSearch: (name: string) => void;
    /** Filled in to start with: what a search found nothing for. */
    initial?: string;
}

/** "Describe what you ate" (#135): a typed line fills the plate, with what each part matched. */
function DescribeMeal({ parts, onParse, onSearch, initial = "" }: DescribeMealProps) {
    const [text, setText] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (!text.trim() || busy) return;
        setBusy(true);
        setError(null);
        try {
            await onParse(text.trim());
            setText("");
        } catch (err) {
            setError((err as { error?: string })?.error ?? "Couldn't read that, try again.");
        }
        setBusy(false);
    }

    return (
        <div className="food-describe">
            <form className="food-describe-form" onSubmit={e => void submit(e)}>
                <Input icon={<MessageSquareText size={16} />} value={text} maxLength={500} enterKeyHint="done"
                    aria-label="Describe what you ate" placeholder="Describe what you ate" autoFocus={!!initial}
                    onChange={e => setText(e.target.value)} />
                <Button type="submit" variant="secondary" disabled={busy || !text.trim()}>Add</Button>
            </form>
            {error && <p className="food-error" role="alert">{error}</p>}
            {parts.length > 0 && (
                <ul className="food-describe-parts" aria-label="On your plate">
                    {parts.map((part, i) => (
                        <li key={i}>
                            {part.match === null ? (
                                <button type="button" className="food-text-btn food-action-btn" onClick={() => onSearch(part.name)}>
                                    <Search size={14} aria-hidden /> Search “{part.text}”
                                </button>
                            ) : (
                                <span>
                                    {part.text}<InlineArrow />{part.match}
                                    {part.items.length === 1 && part.items[0].food && (
                                        <span className="food-muted">, {describeAmount({ ...part.items[0], foodId: part.items[0].food.id })}</span>
                                    )}
                                    {part.generic.length > 0 && (
                                        <span className="food-muted">, {describeAmount({ ...part.generic[0], foodId: "" })}</span>
                                    )}
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

export default DescribeMeal;
